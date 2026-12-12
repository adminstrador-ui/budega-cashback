/**
 * Dados iniciais: Budega Conveniência com configuração padrão.
 * Login do painel: dono@budega.local / budega123
 * PIN do caixa: 1234 (loja "budega")
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const DAY = 24 * 3600_000;

async function main() {
  const org = await prisma.organization.upsert({
    where: { id: 'org_budega' }, update: {}, create: { id: 'org_budega', name: 'Budega Conveniência' },
  });
  const store = await prisma.store.upsert({
    where: { slug: 'budega' }, update: {},
    create: { id: 'store_budega', organizationId: org.id, name: 'Budega Conveniência', slug: 'budega' },
  });
  await prisma.storeSettings.upsert({
    where: { storeId: store.id }, update: {},
    create: {
      storeId: store.id,
      cashbackPercentBps: 300,   // 3%
      validityDays: 60,
      maxRedeemPercentBps: 5000, // até 50% da compra
      minRedeemCents: 500,       // resgate mínimo R$ 5,00
      reservationTtlMinutes: 15,
      redemptionModes: ['MANUAL'],
    },
  });
  await prisma.cashbackRule.upsert({
    where: { id: 'rule_sexta' }, update: {},
    create: { id: 'rule_sexta', storeId: store.id, name: 'Sexta em dobro', percentBps: 600, weekdays: [5], priority: 10, active: false },
  });
  await prisma.user.upsert({
    where: { email: 'dono@budega.local' }, update: {},
    create: { organizationId: org.id, name: 'Ramonn', email: 'dono@budega.local', passwordHash: await bcrypt.hash('budega123', 10), role: 'OWNER' },
  });
  if (!(await prisma.operator.count({ where: { storeId: store.id } }))) {
    await prisma.operator.create({ data: { storeId: store.id, name: 'Caixa 1', pinHash: await bcrypt.hash('1234', 10) } });
  }

  // clientes de demonstração
  const demo = [
    { phone: '+5585999990001', name: 'Ana Souza', cpf: '52998224725', credit: 4820 },
    { phone: '+5585999990002', name: 'Carlos Lima', cpf: null, credit: 1250 },
    { phone: '+5585999990003', name: 'Joana Alves', cpf: null, credit: 310 },
  ];
  for (const d of demo) {
    const c = await prisma.customer.upsert({
      where: { phone: d.phone }, update: {},
      create: { phone: d.phone, name: d.name, cpf: d.cpf, lgpdConsentAt: new Date() },
    });
    const w = await prisma.wallet.upsert({
      where: { storeId_customerId: { storeId: store.id, customerId: c.id } }, update: {},
      create: { storeId: store.id, customerId: c.id },
    });
    if (await prisma.creditLot.count({ where: { walletId: w.id } })) continue;
    const lot = await prisma.creditLot.create({
      data: { walletId: w.id, originalCents: d.credit, remainingCents: d.credit, expiresAt: new Date(Date.now() + 45 * DAY) },
    });
    await prisma.ledgerEntry.create({
      data: { walletId: w.id, type: 'ADJUSTMENT', amountCents: d.credit, balanceAfter: d.credit, lotId: lot.id, note: 'Saldo de demonstração' },
    });
    await prisma.wallet.update({ where: { id: w.id }, data: { balanceCents: d.credit } });
  }
  console.log('Seed ok: dono@budega.local / budega123 · PIN do caixa 1234');
}

main().finally(() => prisma.$disconnect());
