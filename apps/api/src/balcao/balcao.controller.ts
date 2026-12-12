import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Allow, CurrentPrincipal } from '../auth/auth.guard';
import { Principal } from '../auth/auth.types';
import { DomainError } from '../common/domain-error';
import { CustomersService } from '../customers/customers.service';
import { WalletService } from '../wallet/wallet.service';
import { ConfirmDto, CreditSaleDto, RegisterCustomerDto, ReserveDto } from './balcao.dto';

type Op = Extract<Principal, { kind: 'operator' }>;

/** Tela Balcão: o caixa usa no celular/tablet (modo manual). */
@ApiTags('balcao')
@ApiBearerAuth()
@Allow('operator')
@Controller('balcao')
export class BalcaoController {
  constructor(private wallet: WalletService, private customers: CustomersService) {}

  /** Identifica cliente por CPF, celular ou QR e já devolve quanto pode usar. */
  @Get('lookup')
  async lookup(
    @CurrentPrincipal() op: Op,
    @Query('q') q: string,
    @Query('purchaseCents') purchaseRaw?: string,
  ) {
    const purchaseCents = Number(purchaseRaw ?? 0) || 0;
    const c = await this.customers.lookup(q ?? '');
    if (!c) throw new DomainError('CUSTOMER_NOT_FOUND', 'Cliente não cadastrado', 404);
    const quote = await this.wallet.quote(op.storeId, c.id, purchaseCents);
    const next = await this.wallet.nextExpiring(quote.walletId);
    return { customer: { id: c.id, name: c.name, phone: c.phone.slice(-4) }, ...quote, nextExpiring: next };
  }

  @Post('customers')
  register(@Body() dto: RegisterCustomerDto) {
    return this.customers.register(dto);
  }

  /** Reserva o resgate: mostra o valor a lançar no ERP e o código de 6 dígitos. */
  @Post('redemptions')
  reserve(@CurrentPrincipal() op: Op, @Body() dto: ReserveDto) {
    return this.wallet.reserve({
      storeId: op.storeId, customerId: dto.customerId, purchaseCents: dto.purchaseCents,
      amountCents: dto.amountCents, mode: 'MANUAL', actor: { operatorId: op.sub },
    });
  }

  @Post('redemptions/:id/confirm')
  confirm(@CurrentPrincipal() op: Op, @Param('id') id: string, @Body() dto: ConfirmDto) {
    return this.wallet.confirm({
      redemptionId: id, storeId: op.storeId, paidCents: dto.paidCents,
      receiptNumber: dto.receiptNumber, paymentMethod: dto.paymentMethod,
      source: 'BALCAO', actor: { operatorId: op.sub },
    });
  }

  @Post('redemptions/:id/cancel')
  cancel(@CurrentPrincipal() op: Op, @Param('id') id: string) {
    return this.wallet.cancel(id, op.storeId);
  }

  /** Só credita cashback (cliente não quis usar saldo). */
  @Post('sales')
  credit(@CurrentPrincipal() op: Op, @Body() dto: CreditSaleDto) {
    return this.wallet.creditSale({
      storeId: op.storeId, customerId: dto.customerId, paidCents: dto.paidCents,
      receiptNumber: dto.receiptNumber, paymentMethod: dto.paymentMethod,
      source: 'BALCAO', actor: { operatorId: op.sub },
    });
  }
}
