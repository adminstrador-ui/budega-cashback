import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS as S, allocateFifo, calculateCredit, effectivePercentBps,
  generateRedemptionCode, quoteRedeem, isValidCpf, normalizePhone,
} from '../src';

describe('calculateCredit', () => {
  it('3% sobre o valor pago, arredondando para baixo', () => {
    expect(calculateCredit(10_000, S)).toBe(300);
    expect(calculateCredit(3_333, S)).toBe(99);
  });
  it('respeita mínimo e teto', () => {
    const s = { ...S, minPurchaseCents: 2_000, maxCashbackPerPurchaseCents: 500 };
    expect(calculateCredit(1_999, s)).toBe(0);
    expect(calculateCredit(100_000, s)).toBe(500);
  });
});

describe('quoteRedeem', () => {
  it('limita a 50% da compra', () => {
    expect(quoteRedeem(3_200, 5_000, S)).toEqual({ maxRedeemableCents: 1_600 });
  });
  it('não deixa usar abaixo do resgate mínimo', () => {
    expect(quoteRedeem(600, 5_000, S).reason).toBe('BELOW_MINIMUM');
  });
  it('limite diário', () => {
    const s = { ...S, maxRedeemPerDayCents: 2_000 };
    expect(quoteRedeem(10_000, 5_000, s, 1_000).maxRedeemableCents).toBe(1_000);
    expect(quoteRedeem(10_000, 5_000, s, 2_000).reason).toBe('DAILY_LIMIT');
  });
});

describe('allocateFifo', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const lots = [
    { id: 'b', remainingCents: 500, expiresAt: new Date('2027-01-30') },
    { id: 'a', remainingCents: 300, expiresAt: new Date('2027-01-10') },
    { id: 'x', remainingCents: 900, expiresAt: new Date('2026-12-01') }, // vencido
  ];
  it('consome primeiro o que vence antes e ignora vencidos', () => {
    expect(allocateFifo(lots, 600, now)).toEqual([
      { lotId: 'a', cents: 300 }, { lotId: 'b', cents: 300 },
    ]);
  });
  it('falha sem saldo suficiente', () => {
    expect(() => allocateFifo(lots, 900, now)).toThrow('INSUFFICIENT_BALANCE');
  });
});

describe('regras e utilitários', () => {
  it('regra de sexta em dobro', () => {
    const rules = [{ percentBps: 600, weekdays: [5], priority: 1 }];
    expect(effectivePercentBps(S, rules, { weekday: 5, hhmm: '18:00' })).toBe(600);
    expect(effectivePercentBps(S, rules, { weekday: 4, hhmm: '18:00' })).toBe(300);
  });
  it('código com 6 dígitos', () => {
    expect(generateRedemptionCode(() => 0.000042)).toBe('000042');
  });
  it('CPF e celular', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(normalizePhone('(85) 99999-1234')).toBe('+5585999991234');
  });
});
