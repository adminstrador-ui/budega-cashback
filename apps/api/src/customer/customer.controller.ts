import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Allow, CurrentPrincipal } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { DomainError } from '../common/domain-error';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.module';
import { WalletService } from '../wallet/wallet.service';

type C = Extract<Principal, { kind: 'customer' }>;

/** App do cliente. */
@ApiTags('app')
@ApiBearerAuth()
@Allow('customer')
@Controller('me')
export class CustomerController {
  constructor(
    private prisma: PrismaService,
    private wallet: WalletService,
    private customers: CustomersService,
  ) {}

  @Get()
  async me(@CurrentPrincipal() c: C) {
    const customer = await this.prisma.customer.findUniqueOrThrow({
      where: { id: c.sub }, include: { wallets: { include: { store: true } } },
    });
    const wallets = await Promise.all(
      customer.wallets.map(async (w) => ({
        storeId: w.storeId, storeName: w.store.name,
        ...(await this.wallet.balances(w.id)),
        nextExpiring: await this.wallet.nextExpiring(w.id),
      })),
    );
    return { id: customer.id, name: customer.name, phone: customer.phone, wallets };
  }

  @Get('qr')
  qr(@CurrentPrincipal() c: C) {
    return this.customers.qrToken(c.sub);
  }

  @Get('statement')
  async statement(@CurrentPrincipal() c: C, @Query('storeId') storeId: string) {
    const w = await this.prisma.wallet.findUnique({ where: { storeId_customerId: { storeId, customerId: c.sub } } });
    if (!w) return { entries: [] };
    return {
      entries: await this.prisma.ledgerEntry.findMany({
        where: { walletId: w.id }, orderBy: { createdAt: 'desc' }, take: 100,
        select: { id: true, type: true, amountCents: true, balanceAfter: true, createdAt: true, note: true },
      }),
    };
  }

  /** Resgates aguardando confirmação do cliente (quando a loja exige). */
  @Get('redemptions/pending')
  pending(@CurrentPrincipal() c: C) {
    return this.prisma.redemption.findMany({
      where: { wallet: { customerId: c.sub }, status: 'RESERVED', expiresAt: { gt: new Date() }, customerConfirmedAt: null },
      select: { id: true, amountCents: true, purchaseCents: true, expiresAt: true, store: { select: { name: true } } },
    });
  }

  @Post('redemptions/:id/confirm')
  async confirm(@CurrentPrincipal() c: C, @Param('id') id: string) {
    const r = await this.prisma.redemption.updateMany({
      where: { id, wallet: { customerId: c.sub }, status: 'RESERVED', expiresAt: { gt: new Date() } },
      data: { customerConfirmedAt: new Date() },
    });
    if (!r.count) throw new DomainError('NOT_RESERVED', 'Resgate não encontrado ou expirado');
    return { confirmed: true };
  }
}
