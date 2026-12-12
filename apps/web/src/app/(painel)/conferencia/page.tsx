'use client';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, Input, Stat } from '@/components/ui';
import { api, brl } from '@/lib/api';
import { useStore } from '@/lib/use-store';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Relatório diário para bater com o relatório de descontos do ERP (SmartPos). */
export default function Conferencia() {
  const store = useStore();
  const [day, setDay] = useState(today());
  const [rec, setRec] = useState<any | null>(null);

  const load = () => store && api(`/admin/stores/${store.id}/reconciliation?day=${day}`).then(setRec);
  useEffect(() => { load(); }, [store, day]); // eslint-disable-line

  async function csv() {
    const text = await api<string>(`/admin/stores/${store!.id}/reconciliation.csv?day=${day}`);
    const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: `conferencia-${day}.csv` }).click();
  }

  async function reverse(id: string) {
    if (!confirm('Estornar esta venda? O cashback gerado sai do saldo e o saldo usado volta para o cliente.')) return;
    await api(`/admin/stores/${store!.id}/sales/${id}/reverse`, { method: 'POST' });
    load();
  }

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-bordo">Conferência do caixa</h1>
          <p className="text-sm text-neutral-500">Compare o total de descontos com o relatório de descontos do ERP.</p>
        </div>
        <div className="flex gap-2">
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-44" />
          <Button variant="secondary" onClick={csv}><Download size={16} /> CSV</Button>
        </div>
      </header>
      {rec && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <Stat accent label="Descontos de cashback" value={brl(rec.totals.discountCents)} hint="deve bater com o ERP" />
            <Stat label="Cashback gerado" value={brl(rec.totals.cashbackCents)} hint={`${rec.totals.sales} vendas`} />
            <Stat label="Vendas sem cupom" value={String(rec.totals.withoutReceipt)} hint="conferir com o operador" />
          </div>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-left text-neutral-500">
                <tr>
                  <th className="p-3">Hora</th><th className="p-3">Cupom</th><th className="p-3">Operador</th><th className="p-3">Cliente</th>
                  <th className="p-3 text-right">Total</th><th className="p-3 text-right">Desconto</th><th className="p-3 text-right">Pago</th>
                  <th className="p-3 text-right">Cashback</th><th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {rec.rows.map((r: any) => (
                  <tr key={r.saleId} className={`border-t ${r.reversed ? 'text-neutral-400 line-through' : ''}`}>
                    <td className="p-3">{new Date(r.time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</td>
                    <td className="p-3 font-mono">{r.receiptNumber ?? <Badge tone="red">sem cupom</Badge>}</td>
                    <td className="p-3">{r.operator ?? r.source}</td>
                    <td className="p-3">{r.customer}</td>
                    <td className="p-3 text-right">{brl(r.grossCents)}</td>
                    <td className="p-3 text-right font-semibold text-rubi">{r.discountCents ? brl(r.discountCents) : '—'}</td>
                    <td className="p-3 text-right">{brl(r.paidCents)}</td>
                    <td className="p-3 text-right text-emerald-700">{brl(r.cashbackCents)}</td>
                    <td className="p-3 text-right">
                      {!r.reversed && <button onClick={() => reverse(r.saleId)} className="text-xs text-neutral-400 hover:text-rubi">Estornar</button>}
                    </td>
                  </tr>
                ))}
                {!rec.rows.length && <tr><td colSpan={9} className="p-6 text-center text-neutral-400">Nenhuma venda neste dia</td></tr>}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}
