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
  if (process.env.DEMO_HISTORY !== '0') await demoHistory(store.id);
  console.log('Seed ok: dono@budega.local / budega123 · PIN do caixa 1234');
}

main().finally(() => prisma.$disconnect());

/** Histórico fictício de 30 dias para o painel não começar vazio (DEMO_HISTORY=0 desliga). */
async function demoHistory(storeId: string) {
  if (await prisma.sale.count({ where: { storeId } })) return;
  const names = ['Ana Souza', 'Carlos Lima', 'Joana Alves', 'Pedro Rocha', 'Marina Costa', 'Lucas Melo',
    'Fernanda Dias', 'Rafael Nunes', 'Bianca Freitas', 'Diego Pires', 'Larissa Gomes', 'Tiago Moura'];
  const op = await prisma.operator.findFirstOrThrow({ where: { storeId } });
  const wallets = [];
  for (let i = 0; i < names.length; i++) {
    const phone = `+55859999900${String(i + 1).padStart(2, '0')}`;
    const c = await prisma.customer.upsert({ where: { phone }, update: {}, create: { phone, name: names[i], lgpdConsentAt: new Date() } });
    wallets.push(await prisma.wallet.upsert({
      where: { storeId_customerId: { storeId, customerId: c.id } }, update: {}, create: { storeId, customerId: c.id },
    }));
  }
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let receipt = 1000;
  for (let d = 30; d >= 1; d--) {
    const n = 4 + Math.floor(rnd() * 7);
    for (let k = 0; k < n; k++) {
      const w = wallets[Math.floor(rnd() * wallets.length)];
      const at = new Date(Date.now() - d * DAY + (9 + rnd() * 12) * 3600_000);
      const gross = 800 + Math.floor(rnd() * 11200);
      const lots = await prisma.creditLot.findMany({ where: { walletId: w.id, remainingCents: { gt: 0 } }, orderBy: { expiresAt: 'asc' } });
      const avail = lots.reduce((a, l) => a + l.remainingCents, 0);
      let discount = 0;
      if (avail >= 800 && rnd() < 0.2) discount = Math.min(Math.floor(avail * 0.6), Math.floor(gross / 2));
      const paid = gross - discount;
      const cashback = Math.floor(paid * 0.03);
      const sale = await prisma.sale.create({ data: {
        storeId, walletId: w.id, operatorId: op.id, source: 'BALCAO', grossCents: gross, discountCents: discount,
        paidCents: paid, cashbackCents: cashback, receiptNumber: `NFC-${++receipt}`, paymentMethod: rnd() < 0.5 ? 'PIX' : 'Cartão', createdAt: at,
      } });
      let bal = avail;
      if (discount) {
        let left = discount;
        for (const l of lots) {
          if (!left) break;
          const take = Math.min(left, l.remainingCents);
          await prisma.creditLot.update({ where: { id: l.id }, data: { remainingCents: { decrement: take } } });
          left -= take;
        }
        bal -= discount;
        await prisma.redemption.create({ data: {
          storeId, walletId: w.id, operatorId: op.id, code: String(100000 + receipt), mode: 'MANUAL', status: 'CONFIRMED',
          purchaseCents: gross, amountCents: discount, expiresAt: at, saleId: sale.id, createdAt: at, resolvedAt: at,
        } });
        await prisma.ledgerEntry.create({ data: { walletId: w.id, type: 'REDEMPTION', amountCents: -discount, balanceAfter: bal, saleId: sale.id, createdAt: at } });
      }
      if (cashback) {
        const lot = await prisma.creditLot.create({ data: {
          walletId: w.id, originalCents: cashback, remainingCents: cashback, saleId: sale.id,
          expiresAt: new Date(at.getTime() + 60 * DAY), createdAt: at,
        } });
        bal += cashback;
        await prisma.ledgerEntry.create({ data: { walletId: w.id, type: 'CREDIT', amountCents: cashback, balanceAfter: bal, saleId: sale.id, lotId: lot.id, createdAt: at } });
      }
      await prisma.wallet.update({ where: { id: w.id }, data: { balanceCents: bal } });
    }
  }
}
