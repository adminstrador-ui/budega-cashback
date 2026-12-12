import { StoreCashbackSettings } from './settings';

/** Arredonda para baixo: nunca damos centavo a mais. */
const pct = (cents: number, bps: number) => Math.floor((cents * bps) / 10_000);

/** Regra especial (dia da semana, horário, campanha) que substitui o % padrão. */
export interface CashbackRule {
  percentBps: number;
  /** 0 = domingo ... 6 = sábado. Vazio = todos os dias. */
  weekdays?: number[];
  /** Horário "HH:MM" (fuso da loja). */
  startTime?: string;
  endTime?: string;
  priority?: number;
}

/** Escolhe o % que vale para o momento da venda (regra de maior prioridade que casar). */
export function effectivePercentBps(
  settings: StoreCashbackSettings,
  rules: CashbackRule[],
  at: { weekday: number; hhmm: string },
): number {
  const matching = rules
    .filter((r) => !r.weekdays?.length || r.weekdays.includes(at.weekday))
    .filter((r) => !r.startTime || at.hhmm >= r.startTime)
    .filter((r) => !r.endTime || at.hhmm < r.endTime)
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  return matching[0]?.percentBps ?? settings.cashbackPercentBps;
}

/**
 * Cashback gerado numa compra. `paidCents` é o que o cliente pagou
 * em dinheiro/cartão (já descontado o saldo usado), então a parte paga
 * com cashback não gera cashback novo.
 */
export function calculateCredit(
  paidCents: number,
  settings: StoreCashbackSettings,
  percentBps = settings.cashbackPercentBps,
): number {
  if (paidCents <= 0 || paidCents < settings.minPurchaseCents) return 0;
  const raw = pct(paidCents, percentBps);
  return settings.maxCashbackPerPurchaseCents == null
    ? raw
    : Math.min(raw, settings.maxCashbackPerPurchaseCents);
}

export interface RedeemQuote {
  /** Quanto o cliente pode usar nesta compra. 0 = não pode usar. */
  maxRedeemableCents: number;
  /** Motivo quando não pode usar. */
  reason?: 'NO_BALANCE' | 'BELOW_MINIMUM' | 'DAILY_LIMIT';
}

/** Quanto do saldo pode ser usado numa compra de `purchaseCents`. */
export function quoteRedeem(
  purchaseCents: number,
  availableCents: number,
  settings: StoreCashbackSettings,
  redeemedTodayCents = 0,
): RedeemQuote {
  if (availableCents <= 0) return { maxRedeemableCents: 0, reason: 'NO_BALANCE' };
  let max = Math.min(availableCents, pct(purchaseCents, settings.maxRedeemPercentBps));
  if (settings.maxRedeemPerDayCents != null) {
    const left = settings.maxRedeemPerDayCents - redeemedTodayCents;
    if (left <= 0) return { maxRedeemableCents: 0, reason: 'DAILY_LIMIT' };
    max = Math.min(max, left);
  }
  if (max < settings.minRedeemCents) return { maxRedeemableCents: 0, reason: 'BELOW_MINIMUM' };
  return { maxRedeemableCents: max };
}

/** Lote de crédito com saldo restante, usado no consumo FIFO. */
export interface CreditLot {
  id: string;
  remainingCents: number;
  expiresAt: Date;
}

/**
 * Consome os lotes que vencem primeiro (FIFO por validade).
 * Devolve quanto tirar de cada lote. Lança erro se faltar saldo.
 */
export function allocateFifo(lots: CreditLot[], amountCents: number, now = new Date()) {
  const usable = lots
    .filter((l) => l.remainingCents > 0 && l.expiresAt > now)
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
  const out: { lotId: string; cents: number }[] = [];
  let left = amountCents;
  for (const lot of usable) {
    if (left === 0) break;
    const take = Math.min(lot.remainingCents, left);
    out.push({ lotId: lot.id, cents: take });
    left -= take;
  }
  if (left > 0) throw new Error('INSUFFICIENT_BALANCE');
  return out;
}

/** Código de resgate de 6 dígitos (o caller garante unicidade entre ativos). */
export function generateRedemptionCode(rand: () => number = Math.random): string {
  return String(Math.floor(rand() * 1_000_000)).padStart(6, '0');
}

export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
