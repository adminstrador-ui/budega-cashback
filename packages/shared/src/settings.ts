/** Modos de resgate suportados. Uma loja pode ter mais de um ativo. */
export type RedemptionMode = 'MANUAL' | 'AUTOMATIC';

/**
 * Configuração de cashback de uma loja. Valores em centavos e
 * percentuais em basis points (1% = 100 bps) para evitar float.
 */
export interface StoreCashbackSettings {
  /** % de cashback sobre o valor pago. 300 = 3% */
  cashbackPercentBps: number;
  /** Dias até o crédito expirar. */
  validityDays: number;
  /** Compra mínima para gerar cashback (centavos). */
  minPurchaseCents: number;
  /** Teto de cashback gerado por compra (centavos). null = sem teto. */
  maxCashbackPerPurchaseCents: number | null;
  /** % máximo da compra que pode ser pago com saldo. 5000 = 50% */
  maxRedeemPercentBps: number;
  /** Resgate mínimo (centavos). */
  minRedeemCents: number;
  /** Limite de resgate por cliente por dia (centavos). null = sem limite. */
  maxRedeemPerDayCents: number | null;
  /** Minutos que um resgate fica reservado aguardando confirmação no balcão. */
  reservationTtlMinutes: number;
  /** Modos de resgate ativos na loja. */
  redemptionModes: RedemptionMode[];
  /** Exige confirmação do cliente (app/SMS) antes de liberar o resgate. */
  requireCustomerConfirmation: boolean;
}

/** Padrões razoáveis para começar; o lojista ajusta no painel. */
export const DEFAULT_SETTINGS: StoreCashbackSettings = {
  cashbackPercentBps: 300,
  validityDays: 60,
  minPurchaseCents: 0,
  maxCashbackPerPurchaseCents: null,
  maxRedeemPercentBps: 5000,
  minRedeemCents: 500,
  maxRedeemPerDayCents: null,
  reservationTtlMinutes: 15,
  redemptionModes: ['MANUAL'],
  requireCustomerConfirmation: false,
};
