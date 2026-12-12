import { Injectable, Logger } from '@nestjs/common';
import { formatBRL } from '@budega/shared';

/**
 * Envio de mensagens ao cliente. Em dev escreve no console.
 * Produção: plugar WhatsApp Business API / SMS e Expo Push aqui.
 */
@Injectable()
export class NotificationsService {
  private log = new Logger('Notify');
  private provider = process.env.OTP_PROVIDER ?? 'console';

  async sendOtp(phone: string, code: string) {
    this.log.log(`[${this.provider}] OTP para ${phone}: ${code}`);
  }

  async balanceUpdated(phone: string, info: { creditedCents: number; balanceCents: number; storeName: string }) {
    this.log.log(
      `[${this.provider}] ${phone}: você ganhou ${formatBRL(info.creditedCents)} na ${info.storeName}. ` +
        `Saldo: ${formatBRL(info.balanceCents)}`,
    );
  }
}
