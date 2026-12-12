/**
 * Modo automático: cada fornecedor de maquininha tem um adaptador que
 * traduz o payload dele para o formato comum. O app na maquininha
 * (Kotlin na Cielo LIO, etc.) chama /pos/:provider/*.
 */
export interface PosQuoteRequest {
  serial: string;
  customerRef: string; // QR do app, CPF ou celular
  purchaseCents: number;
}

export interface PosConfirmRequest {
  serial: string;
  redemptionId?: string;
  customerRef?: string;
  paidCents: number;
  transactionId: string;
  paymentMethod?: string;
}

export interface PosAdapter {
  readonly provider: string;
  parseQuote(body: unknown): PosQuoteRequest;
  parseConfirm(body: unknown): PosConfirmRequest;
}
