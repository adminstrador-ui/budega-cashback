import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { normalizePhone } from '@budega/shared';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { DomainError } from '../common/domain-error';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.module';
import { Principal } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private notify: NotificationsService,
  ) {}

  private sign(p: Principal, expiresIn: string) {
    return this.jwt.signAsync(p, { expiresIn });
  }

  async adminLogin(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }
    const stores = await this.prisma.store.findMany({
      where: { organizationId: user.organizationId },
      select: { id: true, name: true, slug: true },
    });
    const token = await this.sign(
      { kind: 'user', sub: user.id, orgId: user.organizationId, role: user.role }, '12h',
    );
    return { token, user: { id: user.id, name: user.name, role: user.role }, stores };
  }

  /** Login do caixa na tela Balcão. PIN único por loja. */
  async operatorLogin(storeSlug: string, pin: string) {
    const store = await this.prisma.store.findUnique({
      where: { slug: storeSlug },
      include: { operators: { where: { active: true } } },
    });
    if (!store) throw new UnauthorizedException('Loja não encontrada');
    for (const op of store.operators) {
      if (await bcrypt.compare(pin, op.pinHash)) {
        const token = await this.sign(
          { kind: 'operator', sub: op.id, storeId: store.id, role: op.role }, '14h',
        );
        return { token, operator: { id: op.id, name: op.name }, store: { id: store.id, name: store.name } };
      }
    }
    throw new UnauthorizedException('PIN inválido');
  }

  /** Envia código de 6 dígitos por WhatsApp/SMS. Cria o cliente se for novo. */
  async requestOtp(rawPhone: string) {
    const phone = normalizePhone(rawPhone);
    if (!phone) throw new DomainError('INVALID_PHONE', 'Celular inválido');
    const customer = await this.prisma.customer.upsert({
      where: { phone }, update: {}, create: { phone },
    });
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.otpCode.create({
      data: {
        customerId: customer.id,
        codeHash: await bcrypt.hash(code, 8),
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    await this.notify.sendOtp(phone, code);
    return { sent: true };
  }

  async verifyOtp(rawPhone: string, code: string, name?: string) {
    const phone = normalizePhone(rawPhone);
    const customer = phone && (await this.prisma.customer.findUnique({ where: { phone } }));
    if (!customer) throw new UnauthorizedException();
    const otp = await this.prisma.otpCode.findFirst({
      where: { customerId: customer.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.attempts >= 5) throw new UnauthorizedException('Código expirado');
    if (!(await bcrypt.compare(code, otp.codeHash))) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException('Código inválido');
    }
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
    const updated = await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        name: customer.name ?? name,
        lgpdConsentAt: customer.lgpdConsentAt ?? new Date(),
      },
    });
    const token = await this.sign({ kind: 'customer', sub: customer.id }, '30d');
    return { token, customer: { id: updated.id, name: updated.name, phone: updated.phone } };
  }
}
