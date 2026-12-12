import {
  Body, Controller, Delete, ForbiddenException, Get, Header, Param, Post, Put, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import * as bcrypt from 'bcryptjs';
import { Allow, CurrentPrincipal } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { DomainError } from '../common/domain-error';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.module';
import { SettingsService } from '../wallet/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { AdjustDto, AdminSaleDto, OperatorDto, RuleDto, UpdateSettingsDto } from './admin.dto';
import { ReportsService } from './reports.service';

type User = Extract<Principal, { kind: 'user' }>;

/** Painel web do lojista. Todas as rotas checam se a loja é da organização do usuário. */
@ApiTags('admin')
@ApiBearerAuth()
@Allow('user')
@Controller('admin/stores/:storeId')
export class AdminController {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private wallet: WalletService,
    private customers: CustomersService,
    private reports: ReportsService,
  ) {}

  private async own(u: User, storeId: string) {
    const s = await this.prisma.store.findFirst({ where: { id: storeId, organizationId: u.orgId } });
    if (!s) throw new ForbiddenException();
    return s;
  }

  // ---- dashboard e relatórios ----
  @Get('dashboard')
  async dashboard(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Query('days') days = '30') {
    await this.own(u, id);
    const to = new Date();
    const from = new Date(to.getTime() - Number(days) * 24 * 3600_000);
    return this.reports.dashboard(id, from, to);
  }

  @Get('reconciliation')
  async reconciliation(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Query('day') day: string) {
    await this.own(u, id);
    return this.reports.reconciliation(id, day);
  }

  @Get('reconciliation.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async reconciliationCsv(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Query('day') day: string) {
    await this.own(u, id);
    return this.reports.toCsv(await this.reports.reconciliation(id, day));
  }

  // ---- configuração ----
  @Get('settings')
  async getSettings(@CurrentPrincipal() u: User, @Param('storeId') id: string) {
    await this.own(u, id);
    return this.settings.get(id);
  }

  @Put('settings')
  async putSettings(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Body() dto: UpdateSettingsDto) {
    await this.own(u, id);
    await this.settings.update(id, dto);
    await this.prisma.auditLog.create({ data: { storeId: id, actorType: 'USER', actorId: u.sub, action: 'settings.update', payload: dto as object } });
    return this.settings.get(id);
  }

  @Get('rules')
  async rules(@CurrentPrincipal() u: User, @Param('storeId') id: string) {
    await this.own(u, id);
    return this.prisma.cashbackRule.findMany({ where: { storeId: id }, orderBy: { priority: 'desc' } });
  }

  @Post('rules')
  async addRule(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Body() dto: RuleDto) {
    await this.own(u, id);
    return this.prisma.cashbackRule.create({ data: { storeId: id, ...dto } });
  }

  @Delete('rules/:ruleId')
  async delRule(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('ruleId') ruleId: string) {
    await this.own(u, id);
    await this.prisma.cashbackRule.updateMany({ where: { id: ruleId, storeId: id }, data: { active: false } });
    return { ok: true };
  }

  // ---- clientes ----
  @Get('customers')
  async customersList(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Query('q') q?: string) {
    await this.own(u, id);
    const digits = q?.replace(/\D/g, '');
    return this.prisma.wallet.findMany({
      where: {
        storeId: id,
        ...(q && {
          customer: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              ...(digits ? [{ cpf: { contains: digits } }, { phone: { contains: digits } }] : []),
            ],
          },
        }),
      },
      include: { customer: true },
      orderBy: { balanceCents: 'desc' },
      take: 100,
    });
  }

  @Get('customers/:customerId/statement')
  async statement(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('customerId') cid: string) {
    await this.own(u, id);
    const w = await this.wallet.getOrCreateWallet(id, cid);
    const [entries, balances] = await Promise.all([
      this.prisma.ledgerEntry.findMany({ where: { walletId: w.id }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.wallet.balances(w.id),
    ]);
    return { ...balances, entries };
  }

  @Post('customers/:customerId/adjust')
  async adjust(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('customerId') cid: string, @Body() dto: AdjustDto) {
    await this.own(u, id);
    if (u.role === 'CASHIER') throw new ForbiddenException();
    return this.wallet.adjust(id, cid, dto.amountCents, dto.note, { userId: u.sub });
  }

  @Get('customers/:customerId/export')
  async export(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('customerId') cid: string) {
    await this.own(u, id);
    return this.customers.exportData(cid);
  }

  @Delete('customers/:customerId')
  async anonymize(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('customerId') cid: string) {
    await this.own(u, id);
    if (u.role !== 'OWNER') throw new ForbiddenException();
    return this.customers.anonymize(cid);
  }

  // ---- vendas (plano B do balcão) ----
  @Post('sales')
  async addSale(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Body() dto: AdminSaleDto) {
    await this.own(u, id);
    return this.wallet.creditSale({ storeId: id, ...dto, source: 'ADMIN', actor: { userId: u.sub } });
  }

  @Post('sales/:saleId/reverse')
  async reverse(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('saleId') saleId: string) {
    await this.own(u, id);
    return this.wallet.reverseSale(id, saleId, { userId: u.sub });
  }

  // ---- operadores ----
  @Get('operators')
  async operators(@CurrentPrincipal() u: User, @Param('storeId') id: string) {
    await this.own(u, id);
    return this.prisma.operator.findMany({
      where: { storeId: id }, select: { id: true, name: true, role: true, active: true, createdAt: true },
    });
  }

  @Post('operators')
  async addOperator(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Body() dto: OperatorDto) {
    await this.own(u, id);
    const ops = await this.prisma.operator.findMany({ where: { storeId: id, active: true } });
    for (const op of ops) {
      if (await bcrypt.compare(dto.pin, op.pinHash)) throw new DomainError('PIN_IN_USE', 'Esse PIN já é de outro operador');
    }
    const op = await this.prisma.operator.create({
      data: { storeId: id, name: dto.name, role: dto.role ?? 'CASHIER', pinHash: await bcrypt.hash(dto.pin, 10) },
    });
    return { id: op.id, name: op.name, role: op.role };
  }

  @Delete('operators/:operatorId')
  async disableOperator(@CurrentPrincipal() u: User, @Param('storeId') id: string, @Param('operatorId') oid: string) {
    await this.own(u, id);
    await this.prisma.operator.updateMany({ where: { id: oid, storeId: id }, data: { active: false } });
    return { ok: true };
  }
}
