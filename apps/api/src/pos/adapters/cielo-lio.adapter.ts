import { PosConfirmRequest } from './pos-adapter';
import { GenericAdapter } from './generic.adapter';

/**
 * Cielo LIO: o app Kotlin usa o Order Manager SDK. Ao concluir o pagamento,
 * envia o `order.id` e o `payment.cieloCode`/`authCode`. Ajustar aqui
 * os nomes de campos conforme a certificação.
 */
export class CieloLioAdapter extends GenericAdapter {
  constructor() {
    super('cielo-lio');
  }

  override parseConfirm(body: unknown): PosConfirmRequest {
    const b = body as Record<string, unknown>;
    return super.parseConfirm({
      ...b,
      transactionId: b.transactionId ?? b.cieloCode ?? b.orderId,
      paidCents: b.paidCents ?? b.amount, // LIO trabalha em centavos
      paymentMethod: b.paymentMethod ?? b.primaryProductName,
    });
  }
}
