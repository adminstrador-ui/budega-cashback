'use client';
import { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Stat } from '@/components/ui';
import { api, brl } from '@/lib/api';
import { useStore } from '@/lib/use-store';

type Dash = {
  salesCount: number; generatedCents: number; redeemedCents: number; outstandingCents: number;
  activeCustomers: number; avgTicketWithCashbackCents: number; avgTicketWithoutCashbackCents: number;
  daily: { day: string; generatedCents: number; redeemedCents: number }[];
};

export default function Dashboard() {
  const store = useStore();
  const [days, setDays] = useState(30);
  const [d, setD] = useState<Dash | null>(null);

  useEffect(() => {
    if (store) api<Dash>(`/admin/stores/${store.id}/dashboard?days=${days}`).then(setD);
  }, [store, days]);

  const lift = d && d.avgTicketWithoutCashbackCents
    ? Math.round(((d.avgTicketWithCashbackCents - d.avgTicketWithoutCashbackCents) / d.avgTicketWithoutCashbackCents) * 100)
    : null;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-neutral-500">{store?.name}</p>
          <h1 className="text-3xl font-bold text-bordo">Visão geral</h1>
        </div>
        <div className="flex rounded-xl bg-white p-1 shadow-sm">
          {[7, 30, 90].map((n) => (
            <button key={n} onClick={() => setDays(n)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${days === n ? 'bg-bordo text-white' : 'text-neutral-600'}`}>
              {n} dias
            </button>
          ))}
        </div>
      </header>

      {!d ? <p className="text-neutral-400">Carregando…</p> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat accent label="Cashback gerado" value={brl(d.generatedCents)} hint={`${d.salesCount} vendas`} />
            <Stat label="Cashback usado" value={brl(d.redeemedCents)} hint="descontos lançados no caixa" />
            <Stat label="Saldo em aberto" value={brl(d.outstandingCents)} hint="crédito ainda não usado" />
            <Stat label="Clientes ativos" value={String(d.activeCustomers)} hint={lift != null ? `ticket ${lift >= 0 ? '+' : ''}${lift}% quando usam cashback` : undefined} />
          </div>

          <Card className="mt-6">
            <h2 className="mb-4 text-lg font-semibold">Gerado x usado por dia</h2>
            <div className="h-72">
              <ResponsiveContainer>
                <AreaChart data={d.daily.map((x) => ({ ...x, gerado: x.generatedCents / 100, usado: x.redeemedCents / 100 }))}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#B8141B" stopOpacity={0.25} /><stop offset="100%" stopColor="#B8141B" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F6A61E" stopOpacity={0.3} /><stop offset="100%" stopColor="#F6A61E" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#eee" />
                  <XAxis dataKey="day" tickFormatter={(v) => v.slice(8, 10) + '/' + v.slice(5, 7)} tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis tickFormatter={(v) => `R$${v}`} tickLine={false} axisLine={false} fontSize={12} width={60} />
                  <Tooltip formatter={(v: number) => brl(Math.round(v * 100))} />
                  <Area type="monotone" dataKey="gerado" name="Gerado" stroke="#B8141B" strokeWidth={2} fill="url(#g1)" />
                  <Area type="monotone" dataKey="usado" name="Usado" stroke="#F6A61E" strokeWidth={2} fill="url(#g2)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
