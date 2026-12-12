import { Injectable } from '@nestjs/common';
import { DEFAULT_SETTINGS, StoreCashbackSettings } from '@budega/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get(storeId: string, db: Db = this.prisma): Promise<StoreCashbackSettings> {
    const s = await db.storeSettings.findUnique({ where: { storeId } });
    if (!s) return DEFAULT_SETTINGS;
    return {
      cashbackPercentBps: s.cashbackPercentBps,
      validityDays: s.validityDays,
      minPurchaseCents: s.minPurchaseCents,
      maxCashbackPerPurchaseCents: s.maxCashbackPerPurchaseCents,
      maxRedeemPercentBps: s.maxRedeemPercentBps,
      minRedeemCents: s.minRedeemCents,
      maxRedeemPerDayCents: s.maxRedeemPerDayCents,
      reservationTtlMinutes: s.reservationTtlMinutes,
      redemptionModes: s.redemptionModes,
      requireCustomerConfirmation: s.requireCustomerConfirmation,
    };
  }

  update(storeId: string, data: Partial<StoreCashbackSettings>) {
    return this.prisma.storeSettings.upsert({
      where: { storeId },
      update: data,
      create: { storeId, ...DEFAULT_SETTINGS, ...data },
    });
  }
}
