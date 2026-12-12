import { Injectable } from '@nestjs/common';
import {
  allocateFifo, calculateCredit, effectivePercentBps, generateRedemptionCode, quoteRedeem,
} from '@budega/shared';
import { LedgerType, Prisma, RedemptionMode, SaleSource } from '@prisma/client';
import { DomainError } from '../common/domain-error';
import { storeLocalTime } from '../common/store-time';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.module';
import { SettingsService } from './settings.service';

type Tx = Prisma.TransactionClient;
const DAY = 24 * 3600_000;

export interface Actor {
  operatorId?: string;
  userId?: string;
}

/**
 * Núcleo do cashback. Toda operação que mexe em saldo:
 *  1. abre transação e trava a carteira (SELECT ... FOR UPDATE);
 *  2. altera lotes de crédito;
 *  3. grava lançamento no razão com o saldo resultante.
 */
@Injectable()
export class WalletService {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private notify: NotificationsService,
  ) {}

  // ---------- leitura ----------

  async getOrCreateWallet(storeId: string, customerId: string, db: Tx | PrismaService = this.prisma) {
    return db.wallet.upsert({
      where: { storeId_customerId: { storeId, customerId } },
      update: {},
      create: { storeId, customerId },
    });
  }

  /** Saldo (lotes válidos), quanto está reservado e quanto está disponível. */
  async balances(walletId: string, db: Tx | PrismaService = this.prisma, now = new Date()) {
    const [lots, reserved] = await Promise.all([
      db.creditLot.aggregate({
        where: { walletId, remainingCents: { gt: 0 }, expiresAt: { gt: now } },
        _sum: { remainingCents: true },
      }),
      db.redemption.aggregate({
        where: { walletId, status: 'RESERVED', expiresAt: { gt: now } },
        _sum: { amountCents: true },
      }),
    ]);
    const balanceCents = lots._sum.remainingCents ?? 0;
    const reservedCents = reserved._sum.amountCents ?? 0;
    return { balanceCents, reservedCents, availableCents: Math.max(0, balanceCents - reservedCents) };
  }

  async nextExpiring(walletId: string) {
    const lot = await this.prisma.creditLot.findFirst({
      where: { walletId, remainingCents: { gt: 0 }, expiresAt: { gt: new Date() } },
      orderBy: { expiresAt: 'asc' },
    });
    return lot && { cents: lot.remainingCents, expiresAt: lot.expiresAt };
  }

  private async redeemedToday(tx: Tx, walletId: string) {
    const since = new Date(Date.now() - DAY);
    const r = await tx.redemption.aggregate({
      where: { walletId, status: { in: ['CONFIRMED', 'RESERVED'] }, createdAt: { gte: since } },
      _sum: { amountCents: true },
    });
    return r._sum.amountCents ?? 0;
  }

  /** Quanto o cliente pode usar numa compra (para a tela Balcão / maquininha). */
  async quote(storeId: string, customerId: string, purchaseCents: number) {
    const wallet = await this.getOrCreateWallet(storeId, customerId);
    const s = await this.settings.get(storeId);
    const b = await this.balances(wallet.id);
    const today = await this.redeemedToday(this.prisma as unknown as Tx, wallet.id);
    return { walletId: wallet.id, ...b, ...quoteRedeem(purchaseCents, b.availableCents, s, today) };
  }

  // ---------- escrita ----------

  private async lock(tx: Tx, walletId: string) {
    await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${walletId} FOR UPDATE`;
  }

  private async entry(
    tx: Tx, walletId: string, type: LedgerType, amountCents: number,
    extra: Partial<Prisma.LedgerEntryUncheckedCreateInput> = {},
  ) {
    const { balanceCents } = await this.balances(walletId, tx);
    await tx.wallet.update({ where: { id: walletId }, data: { balanceCents } });
    return tx.ledgerEntry.create({
      data: { walletId, type, amountCents, balanceAfter: balanceCents, ...extra },
    });
  }

  private async addCredit(
    tx: Tx, walletId: string, cents: number, validityDays: number,
    type: LedgerType, extra: Partial<Prisma.LedgerEntryUncheckedCreateInput> = {},
  ) {
    if (cents <= 0) return null;
    const lot = await tx.creditLot.create({
      data: {
        walletId, originalCents: cents, remainingCents: cents,
        expiresAt: new Date(Date.now() + validityDays * DAY), saleId: extra.saleId ?? null,
      },
    });
    await this.entry(tx, walletId, type, cents, { ...extra, lotId: lot.id });
    return lot;
  }

  private async consume(tx: Tx, walletId: string, cents: number) {
    const lots = await tx.creditLot.findMany({
      where: { walletId, remainingCents: { gt: 0 }, expiresAt: { gt: new Date() } },
    });
    let plan;
    try {
      plan = allocateFifo(lots, cents);
    } catch {
      throw new DomainError('INSUFFICIENT_BALANCE', 'Saldo insuficiente');
    }
    for (const p of plan) {
      await tx.creditLot.update({
        where: { id: p.lotId }, data: { remainingCents: { decrement: p.cents } },
      });
    }
  }

  private async percentFor(tx: Tx, storeId: string) {
    const [store, rules, s] = await Promise.all([
      tx.store.findUniqueOrThrow({ where: { id: storeId } }),
      tx.cashbackRule.findMany({ where: { storeId, active: true } }),
      this.settings.get(storeId, tx),
    ]);
    const now = new Date();
    const valid = rules.filter(
      (r) => (!r.validFrom || r.validFrom <= now) && (!r.validUntil || r.validUntil > now),
    );
    const at = storeLocalTime(now, store.timezone);
    return {
      store, settings: s,
      percentBps: effectivePercentBps(s, valid.map((r) => ({ ...r, startTime: r.startTime ?? undefined, endTime: r.endTime ?? undefined })), at),
    };
  }

  /**
   * Etapa 1 do resgate: reserva o valor e gera o código de 6 dígitos.
   * O operador lança esse desconto no ERP (modo manual).
   */
  async reserve(params: {
    storeId: string; customerId: string; purchaseCents: number;
    amountCents?: number; mode: RedemptionMode; actor: Actor;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const s = await this.settings.get(params.storeId, tx);
      if (!s.redemptionModes.includes(params.mode)) {
        throw new DomainError('MODE_DISABLED', `Modo ${params.mode} não está ativo nesta loja`);
      }
      const wallet = await this.getOrCreateWallet(params.storeId, params.customerId, tx);
      await this.lock(tx, wallet.id);
      const b = await this.balances(wallet.id, tx);
      const q = quoteRedeem(params.purchaseCents, b.availableCents, s, await this.redeemedToday(tx, wallet.id));
      if (!q.maxRedeemableCents) throw new DomainError(q.reason ?? 'CANNOT_REDEEM', 'Cliente não pode usar saldo nesta compra');
      const amount = params.amountCents ?? q.maxRedeemableCents;
      if (amount > q.maxRedeemableCents || amount < s.minRedeemCents) {
        throw new DomainError('INVALID_AMOUNT', 'Valor de resgate fora do permitido');
      }
      let code = generateRedemptionCode();
      for (let i = 0; i < 5; i++) {
        const clash = await tx.redemption.findFirst({
          where: { storeId: params.storeId, code, status: 'RESERVED' },
        });
        if (!clash) break;
        code = generateRedemptionCode();
      }
      return tx.redemption.create({
        data: {
          storeId: params.storeId, walletId: wallet.id, operatorId: params.actor.operatorId,
          code, mode: params.mode, purchaseCents: params.purchaseCents, amountCents: amount,
          expiresAt: new Date(Date.now() + s.reservationTtlMinutes * 60_000),
        },
      });
    });
  }

  /**
   * Etapa 2: confirma a venda com o valor pago e o nº do cupom.
   * Debita o saldo (FIFO) e credita o cashback novo sobre o valor pago.
   */
  async confirm(params: {
    redemptionId: string; storeId: string; paidCents: number;
    receiptNumber?: string; posTransactionId?: string; paymentMethod?: string;
    source: SaleSource; actor: Actor;
  }) {
    const result = await this.prisma.$transaction(async (tx) => {
      const r = await tx.redemption.findFirst({
        where: { id: params.redemptionId, storeId: params.storeId },
      });
      if (!r) throw new DomainError('NOT_FOUND', 'Resgate não encontrado', 404);
      await this.lock(tx, r.walletId);
      const fresh = await tx.redemption.findUniqueOrThrow({ where: { id: r.id } });
      if (fresh.status !== 'RESERVED') throw new DomainError('NOT_RESERVED', `Resgate está ${fresh.status}`);
      if (fresh.expiresAt <= new Date()) {
        await tx.redemption.update({ where: { id: r.id }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
        throw new DomainError('EXPIRED', 'O código expirou. Gere um novo resgate.');
      }
      const { store, settings, percentBps } = await this.percentFor(tx, params.storeId);
      if (fresh.customerConfirmedAt == null && settings.requireCustomerConfirmation) {
        throw new DomainError('CUSTOMER_CONFIRMATION_REQUIRED', 'Aguardando o cliente confirmar no app');
      }
      const grossCents = params.paidCents + fresh.amountCents;
      if (fresh.amountCents > Math.floor((grossCents * settings.maxRedeemPercentBps) / 10_000)) {
        throw new DomainError('DISCOUNT_TOO_HIGH', 'Desconto maior que o permitido para o valor final. Cancele e refaça.');
      }

      await this.consume(tx, fresh.walletId, fresh.amountCents);
      const cashbackCents = calculateCredit(params.paidCents, settings, percentBps);
      const sale = await tx.sale.create({
        data: {
          storeId: params.storeId, walletId: fresh.walletId, operatorId: params.actor.operatorId,
          source: params.source, grossCents, discountCents: fresh.amountCents,
          paidCents: params.paidCents, cashbackCents, receiptNumber: params.receiptNumber,
          posTransactionId: params.posTransactionId, paymentMethod: params.paymentMethod,
        },
      });
      await tx.redemption.update({
        where: { id: fresh.id },
        data: { status: 'CONFIRMED', saleId: sale.id, resolvedAt: new Date() },
      });
      await this.entry(tx, fresh.walletId, 'REDEMPTION', -fresh.amountCents, {
        saleId: sale.id, redemptionId: fresh.id, createdBy: params.actor.operatorId,
      });
      await this.addCredit(tx, fresh.walletId, cashbackCents, settings.validityDays, 'CREDIT', {
        saleId: sale.id, createdBy: params.actor.operatorId,
      });
      return { sale, store, walletId: fresh.walletId };
    });
    return this.afterSale(result);
  }

  async cancel(redemptionId: string, storeId: string) {
    const r = await this.prisma.redemption.updateMany({
      where: { id: redemptionId, storeId, status: 'RESERVED' },
      data: { status: 'CANCELLED', resolvedAt: new Date() },
    });
    if (!r.count) throw new DomainError('NOT_RESERVED', 'Resgate não está mais reservado');
    return { cancelled: true };
  }

  /** Venda sem uso de saldo: só credita o cashback. */
  async creditSale(params: {
    storeId: string; customerId: string; paidCents: number; receiptNumber?: string;
    posTransactionId?: string; paymentMethod?: string; source: SaleSource; actor: Actor;
  }) {
    const result = await this.prisma.$transaction(async (tx) => {
      const wallet = await this.getOrCreateWallet(params.storeId, params.customerId, tx);
      await this.lock(tx, wallet.id);
      const { store, settings, percentBps } = await this.percentFor(tx, params.storeId);
      const cashbackCents = calculateCredit(params.paidCents, settings, percentBps);
      const sale = await tx.sale.create({
        data: {
          storeId: params.storeId, walletId: wallet.id, operatorId: params.actor.operatorId,
          source: params.source, grossCents: params.paidCents, paidCents: params.paidCents,
          cashbackCents, receiptNumber: params.receiptNumber,
          posTransactionId: params.posTransactionId, paymentMethod: params.paymentMethod,
        },
      });
      await this.addCredit(tx, wallet.id, cashbackCents, settings.validityDays, 'CREDIT', {
        saleId: sale.id, createdBy: params.actor.operatorId ?? params.actor.userId,
      });
      return { sale, store, walletId: wallet.id };
    });
    return this.afterSale(result);
  }

  private async afterSale(r: { sale: { id: string; cashbackCents: number; discountCents: number; paidCents: number }; store: { name: string }; walletId: string }) {
    const w = await this.prisma.wallet.findUniqueOrThrow({
      where: { id: r.walletId }, include: { customer: true },
    });
    if (r.sale.cashbackCents > 0) {
      await this.notify.balanceUpdated(w.customer.phone, {
        creditedCents: r.sale.cashbackCents, balanceCents: w.balanceCents, storeName: r.store.name,
      });
    }
    return {
      saleId: r.sale.id, discountCents: r.sale.discountCents, paidCents: r.sale.paidCents,
      cashbackCents: r.sale.cashbackCents, balanceCents: w.balanceCents,
    };
  }

  /** Ajuste manual pelo painel (sempre com motivo). */
  async adjust(storeId: string, customerId: string, amountCents: number, note: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const wallet = await this.getOrCreateWallet(storeId, customerId, tx);
      await this.lock(tx, wallet.id);
      if (amountCents > 0) {
        const s = await this.settings.get(storeId, tx);
        await this.addCredit(tx, wallet.id, amountCents, s.validityDays, 'ADJUSTMENT', { note, createdBy: actor.userId });
      } else {
        await this.consume(tx, wallet.id, -amountCents);
        await this.entry(tx, wallet.id, 'ADJUSTMENT', amountCents, { note, createdBy: actor.userId });
      }
      return this.balances(wallet.id, tx);
    });
  }

  /** Estorno de venda: tira o cashback gerado e devolve o saldo usado. */
  async reverseSale(storeId: string, saleId: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({ where: { id: saleId, storeId } });
      if (!sale) throw new DomainError('NOT_FOUND', 'Venda não encontrada', 404);
      if (sale.reversedAt) throw new DomainError('ALREADY_REVERSED', 'Venda já estornada');
      await this.lock(tx, sale.walletId);
      const lot = await tx.creditLot.findFirst({ where: { saleId: sale.id } });
      let removed = 0;
      if (lot && lot.remainingCents > 0) {
        removed = lot.remainingCents;
        await tx.creditLot.update({ where: { id: lot.id }, data: { remainingCents: 0 } });
      }
      // se parte do cashback já foi usada, desconta do saldo restante
      const missing = sale.cashbackCents - removed;
      if (missing > 0) {
        const b = await this.balances(sale.walletId, tx);
        const take = Math.min(missing, b.balanceCents);
        if (take > 0) await this.consume(tx, sale.walletId, take);
        removed += take;
      }
      if (removed) {
        await this.entry(tx, sale.walletId, 'REVERSAL', -removed, { saleId, createdBy: actor.userId, note: 'Estorno do cashback' });
      }
      if (sale.discountCents > 0) {
        const s = await this.settings.get(storeId, tx);
        await this.addCredit(tx, sale.walletId, sale.discountCents, s.validityDays, 'REVERSAL', {
          saleId, createdBy: actor.userId, note: 'Devolução do saldo usado',
        });
      }
      await tx.sale.update({ where: { id: saleId }, data: { reversedAt: new Date() } });
      return this.balances(sale.walletId, tx);
    });
  }

  // ---------- jobs ----------

  async expireReservations() {
    const r = await this.prisma.redemption.updateMany({
      where: { status: 'RESERVED', expiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED', resolvedAt: new Date() },
    });
    return r.count;
  }

  async expireCredits(batch = 500) {
    const lots = await this.prisma.creditLot.findMany({
      where: { remainingCents: { gt: 0 }, expiresAt: { lte: new Date() } },
      take: batch,
    });
    const byWallet = new Map<string, typeof lots>();
    for (const l of lots) byWallet.set(l.walletId, [...(byWallet.get(l.walletId) ?? []), l]);
    for (const [walletId, wl] of byWallet) {
      await this.prisma.$transaction(async (tx) => {
        await this.lock(tx, walletId);
        for (const l of wl) {
          const cur = await tx.creditLot.findUniqueOrThrow({ where: { id: l.id } });
          if (cur.remainingCents <= 0) continue;
          await tx.creditLot.update({ where: { id: l.id }, data: { remainingCents: 0 } });
          await this.entry(tx, walletId, 'EXPIRATION', -cur.remainingCents, { lotId: l.id });
        }
      });
    }
    return lots.length;
  }
}
