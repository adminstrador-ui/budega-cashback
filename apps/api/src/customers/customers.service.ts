import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isValidCpf, normalizePhone, onlyDigits } from '@budega/shared';
import { DomainError } from '../common/domain-error';
import { PrismaService } from '../prisma/prisma.module';

export const QR_PREFIX = 'BDG:';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  /** Token curto (5 min) mostrado como QR Code no app do cliente. */
  async qrToken(customerId: string) {
    const token = await this.jwt.signAsync({ kind: 'qr', sub: customerId }, { expiresIn: '5m' });
    return { qr: QR_PREFIX + token, expiresInSeconds: 300 };
  }

  /** Acha o cliente por QR do app, CPF ou celular. */
  async lookup(q: string) {
    const input = q.trim();
    if (input.startsWith(QR_PREFIX)) {
      try {
        const p = await this.jwt.verifyAsync<{ kind: string; sub: string }>(input.slice(QR_PREFIX.length));
        if (p.kind === 'qr') return this.prisma.customer.findUnique({ where: { id: p.sub } });
      } catch {
        throw new DomainError('QR_EXPIRED', 'QR Code expirado. Peça para o cliente abrir o app de novo.');
      }
    }
    const digits = onlyDigits(input);
    if (digits.length === 11 && isValidCpf(digits)) {
      const byCpf = await this.prisma.customer.findUnique({ where: { cpf: digits } });
      if (byCpf) return byCpf;
    }
    const phone = normalizePhone(input);
    return phone ? this.prisma.customer.findUnique({ where: { phone } }) : null;
  }

  async register(data: { phone: string; cpf?: string; name?: string; lgpdConsent: boolean }) {
    const phone = normalizePhone(data.phone);
    if (!phone) throw new DomainError('INVALID_PHONE', 'Celular inválido');
    const cpf = data.cpf ? onlyDigits(data.cpf) : undefined;
    if (cpf && !isValidCpf(cpf)) throw new DomainError('INVALID_CPF', 'CPF inválido');
    if (!data.lgpdConsent) throw new DomainError('LGPD_CONSENT_REQUIRED', 'Cliente precisa aceitar os termos');
    return this.prisma.customer.upsert({
      where: { phone },
      update: { cpf: cpf ?? undefined, name: data.name ?? undefined },
      create: { phone, cpf, name: data.name, lgpdConsentAt: new Date() },
    });
  }

  /** LGPD: exportação dos dados do cliente. */
  async exportData(customerId: string) {
    return this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { wallets: { include: { entries: true, sales: true } } },
    });
  }

  /** LGPD: anonimiza (mantém o razão contábil, remove dados pessoais). */
  async anonymize(customerId: string) {
    return this.prisma.customer.update({
      where: { id: customerId },
      data: { cpf: null, name: null, birthDate: null, phone: `anon-${customerId}` },
    });
  }
}
