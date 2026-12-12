'use client';
import { Trash2 } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorText, Input, Label } from '@/components/ui';
import { api, brl } from '@/lib/api';
import { useStore } from '@/lib/use-store';

const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const pct = (bps: number) => String(bps / 100).replace('.', ',');
const bps = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);
const reais = (c: number | null) => (c == null ? '' : String(c / 100).replace('.', ','));
const cents = (v: string) => (v.trim() === '' ? null : Math.round(Number(v.replace(',', '.')) * 100));

export default function Configuracoes() {
  const store = useStore();
  const [s, setS] = useState<any | null>(null);
  const [rules, setRules] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [rule, setRule] = useState({ name: '', percent: '', weekdays: [] as number[], startTime: '', endTime: '' });

  const load = () => {
    if (!store) return;
    api(`/admin/stores/${store.id}/settings`).then((x) =>
      setS({
        ...x,
        _pct: pct(x.cashbackPercentBps), _maxRedeem: pct(x.maxRedeemPercentBps),
        _minRedeem: reais(x.minRedeemCents), _minPurchase: reais(x.minPurchaseCents),
        _cap: reais(x.maxCashbackPerPurchaseCents), _daily: reais(x.maxRedeemPerDayCents),
      }),
    );
    api(`/admin/stores/${store.id}/rules`).then(setRules);
  };
  useEffect(load, [store]); // eslint-disable-line

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr(''); setMsg('');
    try {
      await api(`/admin/stores/${store!.id}/settings`, {
        method: 'PUT',
        body: {
          cashbackPercentBps: bps(s._pct),
          validityDays: Number(s.validityDays),
          maxRedeemPercentBps: bps(s._maxRedeem),
          minRedeemCents: cents(s._minRedeem) ?? 0,
          minPurchaseCents: cents(s._minPurchase) ?? 0,
          maxCashbackPerPurchaseCents: cents(s._cap),
          maxRedeemPerDayCents: cents(s._daily),
          reservationTtlMinutes: Number(s.reservationTtlMinutes),
          redemptionModes: s.redemptionModes,
          requireCustomerConfirmation: s.requireCustomerConfirmation,
        },
      });
      setMsg('Configurações salvas');
      load();
    } catch (e: any) { setErr(e.message); }
  }

  async function addRule(e: FormEvent) {
    e.preventDefault();
    await api(`/admin/stores/${store!.id}/rules`, {
      body: {
        name: rule.name, percentBps: bps(rule.percent), weekdays: rule.weekdays, priority: 10,
        startTime: rule.startTime || undefined, endTime: rule.endTime || undefined,
      },
    });
    setRule({ name: '', percent: '', weekdays: [], startTime: '', endTime: '' });
    load();
  }

  const toggleMode = (m: string) =>
    setS({ ...s, redemptionModes: s.redemptionModes.includes(m) ? s.redemptionModes.filter((x: string) => x !== m) : [...s.redemptionModes, m] });

  if (!s) return <p className="text-neutral-400">Carregando…</p>;
  const f = (k: string) => ({ value: s[k] ?? '', onChange: (e: any) => setS({ ...s, [k]: e.target.value }) });

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold text-bordo">Regras e configurações</h1>
      <form onSubmit={save} className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Quanto o cliente ganha</h2>
          <div className="grid grid-cols-2 gap-3">
            <div><Label hint="%">Cashback padrão</Label><Input {...f('_pct')} /></div>
            <div><Label hint="dias">Validade do saldo</Label><Input type="number" {...f('validityDays')} /></div>
            <div><Label hint="R$">Compra mínima</Label><Input {...f('_minPurchase')} /></div>
            <div><Label hint="R$, opcional">Teto por compra</Label><Input {...f('_cap')} placeholder="sem teto" /></div>
          </div>
          <p className="rounded-xl bg-ouro-100 p-3 text-sm text-amber-900">
            Exemplo: compra de R$ 100,00 gera <b>{brl(bps(s._pct || '0'))}</b> de cashback, válido por {s.validityDays} dias.
          </p>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Como o cliente usa</h2>
          <div className="grid grid-cols-2 gap-3">
            <div><Label hint="% da compra">Uso máximo</Label><Input {...f('_maxRedeem')} /></div>
            <div><Label hint="R$">Resgate mínimo</Label><Input {...f('_minRedeem')} /></div>
            <div><Label hint="R$, opcional">Limite por dia</Label><Input {...f('_daily')} placeholder="sem limite" /></div>
            <div><Label hint="min">Validade do código</Label><Input type="number" {...f('reservationTtlMinutes')} /></div>
          </div>
          <div>
            <Label>Modos de resgate</Label>
            <div className="flex flex-wrap gap-2">
              {[['MANUAL', 'Manual no ERP (Balcão)'], ['AUTOMATIC', 'Automático na maquininha']].map(([m, l]) => (
                <button type="button" key={m} onClick={() => toggleMode(m)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium ${s.redemptionModes.includes(m) ? 'border-rubi bg-rubi text-white' : 'border-neutral-200 text-neutral-600'}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.requireCustomerConfirmation}
              onChange={(e) => setS({ ...s, requireCustomerConfirmation: e.target.checked })} className="h-4 w-4 accent-rubi" />
            Cliente precisa confirmar o resgate no app
          </label>
        </Card>

        <div className="flex items-center gap-3 lg:col-span-2">
          <Button>Salvar configurações</Button>
          {msg && <Badge tone="green">{msg}</Badge>}
          <ErrorText>{err}</ErrorText>
        </div>
      </form>

      <Card className="mt-8">
        <h2 className="mb-1 text-lg font-semibold">Regras especiais</h2>
        <p className="mb-4 text-sm text-neutral-500">Substituem o percentual padrão nos dias e horários escolhidos (ex.: sexta em dobro).</p>
        <ul className="mb-5 divide-y">
          {rules.filter((r) => r.active).map((r) => (
            <li key={r.id} className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-medium">{r.name} <Badge tone="gold">{pct(r.percentBps)}%</Badge></p>
                <p className="text-xs text-neutral-500">
                  {r.weekdays.length ? r.weekdays.map((d: number) => WEEK[d]).join(', ') : 'Todos os dias'}
                  {r.startTime && ` · ${r.startTime}–${r.endTime ?? '24:00'}`}
                </p>
              </div>
              <button onClick={async () => { await api(`/admin/stores/${store!.id}/rules/${r.id}`, { method: 'DELETE' }); load(); }}
                className="text-neutral-400 hover:text-rubi"><Trash2 size={18} /></button>
            </li>
          ))}
          {!rules.some((r) => r.active) && <li className="py-2 text-sm text-neutral-400">Nenhuma regra ativa</li>}
        </ul>
        <form onSubmit={addRule} className="grid gap-3 md:grid-cols-[1fr_100px_auto_auto_auto] md:items-end">
          <div><Label>Nome</Label><Input value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} placeholder="Sexta em dobro" required /></div>
          <div><Label hint="%">Cashback</Label><Input value={rule.percent} onChange={(e) => setRule({ ...rule, percent: e.target.value })} required /></div>
          <div className="flex gap-1">
            {WEEK.map((d, i) => (
              <button type="button" key={d}
                onClick={() => setRule({ ...rule, weekdays: rule.weekdays.includes(i) ? rule.weekdays.filter((x) => x !== i) : [...rule.weekdays, i] })}
                className={`h-11 w-10 rounded-lg text-xs font-semibold ${rule.weekdays.includes(i) ? 'bg-bordo text-white' : 'bg-neutral-100 text-neutral-600'}`}>
                {d}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            <Input type="time" value={rule.startTime} onChange={(e) => setRule({ ...rule, startTime: e.target.value })} className="w-28" />
            <Input type="time" value={rule.endTime} onChange={(e) => setRule({ ...rule, endTime: e.target.value })} className="w-28" />
          </div>
          <Button variant="gold">Adicionar</Button>
        </form>
      </Card>
    </>
  );
}
