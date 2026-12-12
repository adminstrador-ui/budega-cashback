import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { storeDayRange } from '../common/store-time';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async dashboard(storeId: string, from: Date, to: Date) {
    const where = { storeId, createdAt: { gte: from, lt: to }, reversedAt: null };
    const [sales, withCb, outstanding, activeCustomers, daily] = await Promise.all([
      this.prisma.sale.aggregate({
        where, _sum: { cashbackCents: true, discountCents: true, paidCents: true }, _count: true,
      }),
      this.prisma.sale.aggregate({ where: { ...where, discountCents: { gt: 0 } }, _avg: { grossCents: true } }),
      this.prisma.creditLot.aggregate({
        where: { wallet: { storeId }, remainingCents: { gt: 0 }, expiresAt: { gt: new Date() } },
        _sum: { remainingCents: true },
      }),
      this.prisma.sale.groupBy({ by: ['walletId'], where }).then((r) => r.length),
      this.prisma.$queryRaw<{ day: Date; generated: bigint; redeemed: bigint }[]>`
        SELECT date_trunc('day', "createdAt" AT TIME ZONE 'America/Sao_Paulo') AS day,
               SUM("cashbackCents") AS generated, SUM("discountCents") AS redeemed
        FROM "Sale"
        WHERE "storeId" = ${storeId} AND "createdAt" >= ${from} AND "createdAt" < ${to} AND "reversedAt" IS NULL
        GROUP BY 1 ORDER BY 1`,
    ]);
    const noCb = await this.prisma.sale.aggregate({ where: { ...where, discountCents: 0 }, _avg: { grossCents: true } });
    return {
      salesCount: sales._count,
      generatedCents: sales._sum.cashbackCents ?? 0,
      redeemedCents: sales._sum.discountCents ?? 0,
      revenueCents: sales._sum.paidCents ?? 0,
      outstandingCents: outstanding._sum.remainingCents ?? 0,
      activeCustomers,
      avgTicketWithCashbackCents: Math.round(withCb._avg.grossCents ?? 0),
      avgTicketWithoutCashbackCents: Math.round(noCb._avg.grossCents ?? 0),
      daily: daily.map((d) => ({
        day: d.day.toISOString().slice(0, 10),
        generatedCents: Number(d.generated), redeemedCents: Number(d.redeemed),
      })),
    };
  }

  /**
   * Conferência diária com o ERP: todo desconto de cashback por cupom.
   * O total deve bater com o relatório de descontos do SmartPos.
   */
  async reconciliation(storeId: string, day: string) {
    const store = await this.prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    const { start, end } = storeDayRange(day, store.timezone);
    const sales = await this.prisma.sale.findMany({
      where: { storeId, createdAt: { gte: start, lt: end } },
      include: { operator: { select: { name: true } }, wallet: { include: { customer: { select: { name: true, phone: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    const rows = sales.map((s) => ({
      saleId: s.id,
      time: s.createdAt.toISOString(),
      receiptNumber: s.receiptNumber,
      operator: s.operator?.name ?? null,
      customer: s.wallet.customer.name ?? `***${s.wallet.customer.phone.slice(-4)}`,
      grossCents: s.grossCents,
      discountCents: s.discountCents,
      paidCents: s.paidCents,
      cashbackCents: s.cashbackCents,
      source: s.source,
      reversed: !!s.reversedAt,
    }));
    const valid = rows.filter((r) => !r.reversed);
    return {
      day,
      totals: {
        sales: valid.length,
        discountCents: valid.reduce((a, r) => a + r.discountCents, 0),
        cashbackCents: valid.reduce((a, r) => a + r.cashbackCents, 0),
        withoutReceipt: valid.filter((r) => !r.receiptNumber).length,
      },
      rows,
    };
  }

  toCsv(rec: Awaited<ReturnType<ReportsService['reconciliation']>>) {
    const head = 'hora;cupom;operador;cliente;total;desconto_cashback;pago;cashback_gerado;origem;estornada';
    const brl = (c: number) => (c / 100).toFixed(2).replace('.', ',');
    const lines = rec.rows.map((r) =>
      [
        new Date(r.time).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
        r.receiptNumber ?? '', r.operator ?? '', r.customer, brl(r.grossCents), brl(r.discountCents),
        brl(r.paidCents), brl(r.cashbackCents), r.source, r.reversed ? 'sim' : 'não',
      ].join(';'),
    );
    return [head, ...lines].join('\n');
  }
}
