'use client';
import { Search, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorText, Input, Label } from '@/components/ui';
import { api, brl, toCents } from '@/lib/api';
import { useStore } from '@/lib/use-store';

const TYPE: Record<string, { label: string; tone: 'green' | 'red' | 'gold' | 'neutral' }> = {
  CREDIT: { label: 'Cashback', tone: 'green' },
  REDEMPTION: { label: 'Usou saldo', tone: 'red' },
  EXPIRATION: { label: 'Expirou', tone: 'neutral' },
  ADJUSTMENT: { label: 'Ajuste', tone: 'gold' },
  REVERSAL: { label: 'Estorno', tone: 'neutral' },
};

export default function Clientes() {
  const store = useStore();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [sel, setSel] = useState<any | null>(null);
  const [stmt, setStmt] = useState<any | null>(null);
  const [adj, setAdj] = useState({ value: '', note: '' });
  const [err, setErr] = useState('');

  const load = () => store && api(`/admin/stores/${store.id}/customers?q=${encodeURIComponent(q)}`).then(setRows);
  useEffect(() => { load(); }, [store]); // eslint-disable-line

  async function open(w: any) {
    setSel(w);
    setStmt(await api(`/admin/stores/${store!.id}/customers/${w.customerId}/statement`));
  }

  async function adjust(e: FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await api(`/admin/stores/${store!.id}/customers/${sel.customerId}/adjust`, {
        body: { amountCents: toCents(adj.value), note: adj.note },
      });
      setAdj({ value: '', note: '' });
      open(sel);
      load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold text-bordo">Clientes</h1>
      <form onSubmit={(e) => { e.preventDefault(); load(); }} className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 text-neutral-400" size={18} />
          <Input className="pl-10" placeholder="Nome, CPF ou celular" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button>Buscar</Button>
      </form>

      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-neutral-500">
            <tr><th className="p-3">Cliente</th><th className="p-3">Celular</th><th className="p-3 text-right">Saldo</th></tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id} onClick={() => open(w)} className="cursor-pointer border-t hover:bg-bordo-50/50">
                <td className="p-3 font-medium">{w.customer.name ?? 'Sem nome'}</td>
                <td className="p-3 text-neutral-500">{w.customer.phone}</td>
                <td className="p-3 text-right font-semibold">{brl(w.balanceCents)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={3} className="p-6 text-center text-neutral-400">Nenhum cliente encontrado</td></tr>}
          </tbody>
        </table>
      </Card>

      {sel && (
        <div className="fixed inset-0 z-20 flex justify-end bg-black/30" onClick={() => setSel(null)}>
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold">{sel.customer.name ?? 'Cliente'}</h2>
                <p className="text-sm text-neutral-500">{sel.customer.phone}</p>
              </div>
              <button onClick={() => setSel(null)}><X /></button>
            </div>
            {stmt && (
              <>
                <div className="mb-5 rounded-2xl bg-bordo p-5 text-white">
                  <p className="text-sm text-white/70">Saldo disponível</p>
                  <p className="font-display text-4xl font-bold">{brl(stmt.availableCents)}</p>
                  {stmt.reservedCents > 0 && <p className="text-sm text-ouro">{brl(stmt.reservedCents)} reservado no caixa</p>}
                </div>
                <form onSubmit={adjust} className="mb-6 space-y-2 rounded-2xl border p-4">
                  <Label hint="(use - para tirar)">Ajuste manual</Label>
                  <div className="flex gap-2">
                    <Input placeholder="10,00" value={adj.value} onChange={(e) => setAdj({ ...adj, value: e.target.value })} className="w-28" />
                    <Input placeholder="Motivo" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} required minLength={3} />
                  </div>
                  <ErrorText>{err}</ErrorText>
                  <Button variant="secondary" className="w-full">Lançar ajuste</Button>
                </form>
                <h3 className="mb-2 font-semibold">Extrato</h3>
                <ul className="divide-y">
                  {stmt.entries.map((e: any) => (
                    <li key={e.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <Badge tone={TYPE[e.type].tone}>{TYPE[e.type].label}</Badge>
                        <p className="mt-1 text-xs text-neutral-400">{new Date(e.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}{e.note ? ` · ${e.note}` : ''}</p>
                      </div>
                      <span className={`font-semibold ${e.amountCents >= 0 ? 'text-emerald-600' : 'text-rubi'}`}>
                        {e.amountCents >= 0 ? '+' : ''}{brl(e.amountCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
