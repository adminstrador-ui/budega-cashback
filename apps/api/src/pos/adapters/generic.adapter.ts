import { DomainError } from '../../common/domain-error';
import { PosAdapter, PosConfirmRequest, PosQuoteRequest } from './pos-adapter';

const need = (b: Record<string, unknown>, k: string) => {
  if (b[k] === undefined || b[k] === null || b[k] === '') throw new DomainError('BAD_REQUEST', `Campo ${k} obrigatório`, 400);
  return b[k];
};

/** Formato padrão (JSON já normalizado). Serve de base para os demais. */
export class GenericAdapter implements PosAdapter {
  constructor(readonly provider: string) {}

  parseQuote(body: unknown): PosQuoteRequest {
    const b = body as Record<string, unknown>;
    return {
      serial: String(need(b, 'serial')),
      customerRef: String(need(b, 'customerRef')),
      purchaseCents: Number(need(b, 'purchaseCents')),
    };
  }

  parseConfirm(body: unknown): PosConfirmRequest {
    const b = body as Record<string, unknown>;
    return {
      serial: String(need(b, 'serial')),
      redemptionId: b.redemptionId ? String(b.redemptionId) : undefined,
      customerRef: b.customerRef ? String(b.customerRef) : undefined,
      paidCents: Number(need(b, 'paidCents')),
      transactionId: String(need(b, 'transactionId')),
      paymentMethod: b.paymentMethod ? String(b.paymentMethod) : undefined,
    };
  }
}
