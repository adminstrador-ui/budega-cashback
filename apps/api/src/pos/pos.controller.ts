import { Body, Controller, Headers, Param, Post, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import * as bcrypt from 'bcryptjs';
import { DomainError } from '../common/domain-error';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.module';
import { WalletService } from '../wallet/wallet.service';
import { CieloLioAdapter } from './adapters/cielo-lio.adapter';
import { GenericAdapter } from './adapters/generic.adapter';
import { PosAdapter } from './adapters/pos-adapter';

const ADAPTERS: Record<string, PosAdapter> = {
  'cielo-lio': new CieloLioAdapter(),
  stone: new GenericAdapter('stone'),
  pagbank: new GenericAdapter('pagbank'),
};

/** Modo automático (maquininha com API). Autentica pela chave do dispositivo. */
@ApiTags('pos')
@Controller('pos/:provider')
export class PosController {
  constructor(
    private prisma: PrismaService,
    private wallet: WalletService,
    private customers: CustomersService,
  ) {}

  private adapter(provider: string) {
    const a = ADAPTERS[provider];
    if (!a) throw new DomainError('UNKNOWN_PROVIDER', 'Fornecedor não suportado', 404);
    return a;
  }

  private async device(provider: string, serial: string, apiKey?: string) {
    const d = await this.prisma.posDevice.findUnique({ where: { provider_serial: { provider, serial } } });
    if (!d || !d.active || !apiKey || !(await bcrypt.compare(apiKey, d.apiKeyHash))) {
      throw new UnauthorizedException('Dispositivo não autorizado');
    }
    return d;
  }

  private async customer(ref: string) {
    const c = await this.customers.lookup(ref);
    if (!c) throw new DomainError('CUSTOMER_NOT_FOUND', 'Cliente não cadastrado', 404);
    return c;
  }

  /** Consulta saldo e já reserva o resgate máximo (a maquininha mostra ao cliente). */
  @Post('redemptions')
  async reserve(@Param('provider') provider: string, @Headers('x-api-key') key: string, @Body() body: unknown) {
    const req = this.adapter(provider).parseQuote(body);
    const d = await this.device(provider, req.serial, key);
    const c = await this.customer(req.customerRef);
    const quote = await this.wallet.quote(d.storeId, c.id, req.purchaseCents);
    if (!quote.maxRedeemableCents) return { canRedeem: false, ...quote };
    const r = await this.wallet.reserve({
      storeId: d.storeId, customerId: c.id, purchaseCents: req.purchaseCents, mode: 'AUTOMATIC', actor: {},
    });
    return { canRedeem: true, redemptionId: r.id, discountCents: r.amountCents, chargeCents: req.purchaseCents - r.amountCents };
  }

  /** Pagamento aprovado: confirma o resgate (ou só credita se não houve resgate). */
  @Post('confirm')
  async confirm(@Param('provider') provider: string, @Headers('x-api-key') key: string, @Body() body: unknown) {
    const req = this.adapter(provider).parseConfirm(body);
    const d = await this.device(provider, req.serial, key);
    const dup = await this.prisma.sale.findUnique({
      where: { storeId_posTransactionId: { storeId: d.storeId, posTransactionId: req.transactionId } },
    });
    if (dup) return { saleId: dup.id, cashbackCents: dup.cashbackCents, duplicate: true };
    if (req.redemptionId) {
      return this.wallet.confirm({
        redemptionId: req.redemptionId, storeId: d.storeId, paidCents: req.paidCents,
        posTransactionId: req.transactionId, paymentMethod: req.paymentMethod, source: 'POS', actor: {},
      });
    }
    const c = await this.customer(req.customerRef ?? '');
    return this.wallet.creditSale({
      storeId: d.storeId, customerId: c.id, paidCents: req.paidCents,
      posTransactionId: req.transactionId, paymentMethod: req.paymentMethod, source: 'POS', actor: {},
    });
  }

  @Post('redemptions/:id/cancel')
  async cancel(@Param('provider') provider: string, @Param('id') id: string, @Headers('x-api-key') key: string, @Body() body: { serial: string }) {
    const d = await this.device(provider, body.serial, key);
    return this.wallet.cancel(id, d.storeId);
  }
}
