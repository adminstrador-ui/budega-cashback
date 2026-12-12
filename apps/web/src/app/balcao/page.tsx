'use client';
/**
 * Tela Balcão (modo manual). Fluxo:
 *  PIN → identificar cliente → valor da compra → reservar resgate
 *  → operador lança o desconto no ERP → confirma com valor pago + cupom.
 */
import { ArrowLeft, Check, Copy, LogOut, QrCode, Search, UserPlus } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button, ErrorText, Input, Label } from '@/components/ui';
import { api, brl, toCents } from '@/lib/api';

type Step = 'pin' | 'find' | 'register' | 'customer' | 'reserved' | 'done';
const B = { tokenKey: 'balcao' as const };

export default function Balcao() {
  const [step, setStep] = useState<Step>('pin');
  const [session, setSession] = useState<{ operator: string; store: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [pin, setPin] = useState('');
  const [q, setQ] = useState('');
  const [purchase, setPurchase] = useState('');
  const [info, setInfo] = useState<any>(null);
  const [red, setRed] = useState<any>(null);
  const [paid, setPaid] = useState('');
  const [receipt, setReceipt] = useState('');
  const [result, setResult] = useState<any>(null);
  const [reg, setReg] = useState({ phone: '', cpf: '', name: '', lgpd: false });

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
    const s = localStorage.getItem('budega:balcao-session');
    if (localStorage.getItem('budega:balcao') && s) { setSession(JSON.parse(s)); setStep('find'); }
  }, []);

  async function run(fn: () => Promise<void>) {
    setErr(''); setBusy(true);
    try { await fn(); } catch (e: any) {
      setErr(e.message);
      if (e.status === 401) { setStep('pin'); }
    } finally { setBusy(false); }
  }

  const reset = () => {
    setQ(''); setPurchase(''); setInfo(null); setRed(null); setPaid(''); setReceipt(''); setResult(null); setErr('');
    setStep('find');
  };

  const login = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api('/auth/operator/login', { body: { storeSlug: process.env.NEXT_PUBLIC_STORE_SLUG ?? 'budega', pin } });
    localStorage.setItem('budega:balcao', r.token);
    const s = { operator: r.operator.name, store: r.store.name };
    localStorage.setItem('budega:balcao-session', JSON.stringify(s));
    setSession(s); setPin(''); setStep('find');
  }); };

  const lookup = (e?: FormEvent) => { e?.preventDefault(); run(async () => {
    try {
      const r = await api(`/balcao/lookup?q=${encodeURIComponent(q)}&purchaseCents=${toCents(purchase)}`, B);
      setInfo(r); setStep('customer');
    } catch (e: any) {
      if (e.code === 'CUSTOMER_NOT_FOUND') {
        const digits = q.replace(/\D/g, '');
        setReg({ phone: digits.length !== 11 || q.includes('(') ? q : '', cpf: '', name: '', lgpd: false });
        setStep('register');
      } else throw e;
    }
  }); };

  const requote = (value: string) => {
    setPurchase(value);
    if (info) api(`/balcao/lookup?q=${encodeURIComponent(q)}&purchaseCents=${toCents(value)}`, B).then(setInfo).catch(() => {});
  };

  const register = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const c = await api('/balcao/customers', { ...B, body: { phone: reg.phone, cpf: reg.cpf || undefined, name: reg.name || undefined, lgpdConsent: reg.lgpd } });
    setQ(c.phone); 
    const r = await api(`/balcao/lookup?q=${encodeURIComponent(c.phone)}&purchaseCents=${toCents(purchase)}`, B);
    setInfo(r); setStep('customer');
  }); };

  const reserve = () => run(async () => {
    const r = await api('/balcao/redemptions', { ...B, body: { customerId: info.customer.id, purchaseCents: toCents(purchase) } });
    setRed(r);
    setPaid(((toCents(purchase) - r.amountCents) / 100).toFixed(2).replace('.', ','));
    setStep('reserved');
  });

  const confirmRed = (e: FormEvent) => { e.preventDefault(); run(async () => {
    setResult(await api(`/balcao/redemptions/${red.id}/confirm`, { ...B, body: { paidCents: toCents(paid), receiptNumber: receipt } }));
    setStep('done');
  }); };

  const creditOnly = (e: FormEvent) => { e.preventDefault(); run(async () => {
    setResult(await api('/balcao/sales', { ...B, body: { customerId: info.customer.id, paidCents: toCents(purchase), receiptNumber: receipt } }));
    setStep('done');
  }); };

  const cancel = () => run(async () => { await api(`/balcao/redemptions/${red.id}/cancel`, { ...B, method: 'POST' }); reset(); });

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col px-5 pb-8 pt-6 text-white">
      <header className="mb-6 flex items-center justify-between">
        <img src="/logo.png" alt="Budega" className="h-10" />
        {session && step !== 'pin' && (
          <button className="flex items-center gap-1.5 text-sm text-white/60"
            onClick={() => { localStorage.removeItem('budega:balcao'); setSession(null); setStep('pin'); }}>
            {session.operator} <LogOut size={16} />
          </button>
        )}
      </header>

      <div className="flex-1 rounded-[28px] bg-white p-5 text-neutral-900 shadow-2xl">
        {step === 'pin' && (
          <form onSubmit={login} className="flex flex-col items-center py-6">
            <h1 className="text-2xl font-bold text-bordo">Balcão</h1>
            <p className="mb-6 text-sm text-neutral-500">Digite seu PIN de operador</p>
            <div className="mb-6 flex gap-3">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`h-4 w-4 rounded-full ${pin.length > i ? 'bg-rubi' : 'bg-neutral-200'}`} />
              ))}
            </div>
            <div className="grid w-full grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => (
                <button type="button" key={k || 'x'} disabled={!k}
                  onClick={() => setPin((p) => (k === '⌫' ? p.slice(0, -1) : (p + k).slice(0, 6)))}
                  className="h-16 rounded-2xl bg-neutral-100 font-display text-2xl font-semibold active:bg-bordo-100 disabled:invisible">
                  {k}
                </button>
              ))}
            </div>
            <div className="mt-4 w-full"><ErrorText>{err}</ErrorText></div>
            <Button size="lg" className="mt-4 w-full" disabled={pin.length < 4 || busy}>Entrar</Button>
          </form>
        )}

        {step === 'find' && (
          <form onSubmit={lookup} className="space-y-5">
            <h2 className="text-xl font-bold">Nova venda</h2>
            <div>
              <Label>Valor da compra</Label>
              <div className="relative">
                <span className="absolute left-4 top-3.5 text-lg text-neutral-400">R$</span>
                <Input inputMode="decimal" autoFocus placeholder="0,00" value={purchase} onChange={(e) => setPurchase(e.target.value)} className="h-14 pl-12 font-display text-2xl" />
              </div>
            </div>
            <div>
              <Label>Cliente</Label>
              <div className="relative">
                <Search className="absolute left-3 top-3.5 text-neutral-400" size={20} />
                <Input placeholder="CPF, celular ou código do app" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 pl-10" required />
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-neutral-400"><QrCode size={14} /> Leitor de QR Code funciona como teclado: é só ler o código do app.</p>
            </div>
            <ErrorText>{err}</ErrorText>
            <Button size="lg" className="w-full" disabled={busy}>Buscar cliente</Button>
          </form>
        )}

        {step === 'register' && (
          <form onSubmit={register} className="space-y-4">
            <button type="button" onClick={reset} className="flex items-center gap-1 text-sm text-neutral-500"><ArrowLeft size={16} /> Voltar</button>
            <h2 className="flex items-center gap-2 text-xl font-bold"><UserPlus /> Cadastrar cliente</h2>
            <div><Label>Celular (WhatsApp)</Label><Input inputMode="tel" value={reg.phone} onChange={(e) => setReg({ ...reg, phone: e.target.value })} required /></div>
            <div><Label hint="(opcional)">Nome</Label><Input value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} /></div>
            <div><Label hint="(opcional)">CPF</Label><Input inputMode="numeric" value={reg.cpf} onChange={(e) => setReg({ ...reg, cpf: e.target.value })} /></div>
            <label className="flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-sm">
              <input type="checkbox" checked={reg.lgpd} onChange={(e) => setReg({ ...reg, lgpd: e.target.checked })} className="mt-0.5 h-4 w-4 accent-rubi" required />
              O cliente aceita participar do programa de cashback e receber o saldo por WhatsApp/SMS (LGPD).
            </label>
            <ErrorText>{err}</ErrorText>
            <Button size="lg" className="w-full" disabled={busy}>Cadastrar e continuar</Button>
          </form>
        )}

        {step === 'customer' && info && (
          <div className="space-y-5">
            <button onClick={reset} className="flex items-center gap-1 text-sm text-neutral-500"><ArrowLeft size={16} /> Outro cliente</button>
            <div className="rounded-3xl bg-bordo p-5 text-white">
              <p className="text-sm text-white/70">{info.customer.name ?? `Cliente final ${info.customer.phone}`}</p>
              <p className="font-display text-4xl font-bold">{brl(info.availableCents)}</p>
              <p className="text-sm text-white/70">de saldo{info.nextExpiring && ` · ${brl(info.nextExpiring.cents)} vence em ${new Date(info.nextExpiring.expiresAt).toLocaleDateString('pt-BR')}`}</p>
            </div>
            <div>
              <Label>Valor da compra</Label>
              <Input inputMode="decimal" value={purchase} onChange={(e) => requote(e.target.value)} className="h-12 font-display text-xl" />
            </div>
            {info.maxRedeemableCents > 0 ? (
              <Button size="lg" variant="gold" className="w-full" onClick={reserve} disabled={busy}>
                Usar {brl(info.maxRedeemableCents)} de cashback
              </Button>
            ) : (
              <p className="rounded-xl bg-neutral-50 p-3 text-sm text-neutral-600">
                {info.reason === 'BELOW_MINIMUM' ? 'Saldo ou compra abaixo do mínimo para usar cashback.' :
                 info.reason === 'DAILY_LIMIT' ? 'Cliente já atingiu o limite de uso de hoje.' : 'Cliente ainda não tem saldo para usar.'}
              </p>
            )}
            <form onSubmit={creditOnly} className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium text-neutral-600">Só creditar o cashback desta compra</p>
              <div className="flex gap-2">
                <Input placeholder="Nº do cupom" value={receipt} onChange={(e) => setReceipt(e.target.value)} required />
                <Button variant="secondary" disabled={busy || !toCents(purchase)}>Creditar</Button>
              </div>
            </form>
            <ErrorText>{err}</ErrorText>
          </div>
        )}

        {step === 'reserved' && red && (
          <form onSubmit={confirmRed} className="space-y-5">
            <div className="rounded-3xl border-2 border-dashed border-ouro bg-ouro-100 p-5 text-center">
              <p className="text-sm font-medium text-amber-900">Aplique este desconto no ERP</p>
              <p className="my-1 font-display text-5xl font-bold text-bordo">{brl(red.amountCents)}</p>
              <p className="text-sm text-amber-900">Código do resgate <b className="font-mono text-lg tracking-widest">{red.code}</b>
                <button type="button" className="ml-1 align-middle" onClick={() => navigator.clipboard?.writeText(red.code)}><Copy size={14} /></button>
              </p>
              <Countdown until={red.expiresAt} />
            </div>
            <ol className="space-y-1 text-sm text-neutral-600">
              <li>1. No SmartPos, lance desconto de <b>{brl(red.amountCents)}</b>.</li>
              <li>2. Finalize a venda normalmente.</li>
              <li>3. Informe abaixo o valor pago e o número do cupom.</li>
            </ol>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Valor pago</Label><Input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} required /></div>
              <div><Label>Nº do cupom</Label><Input value={receipt} onChange={(e) => setReceipt(e.target.value)} required /></div>
            </div>
            <ErrorText>{err}</ErrorText>
            <Button size="lg" className="w-full" disabled={busy}><Check /> Confirmar venda</Button>
            <button type="button" onClick={cancel} className="w-full text-sm text-neutral-500">Cancelar resgate</button>
          </form>
        )}

        {step === 'done' && result && (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="mb-4 grid h-20 w-20 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check size={40} /></div>
            <h2 className="text-2xl font-bold">Venda registrada</h2>
            {result.discountCents > 0 && <p className="mt-1 text-neutral-500">Usou {brl(result.discountCents)} de saldo</p>}
            <p className="mt-4 text-sm text-neutral-500">Cashback ganho</p>
            <p className="font-display text-4xl font-bold text-rubi">+{brl(result.cashbackCents)}</p>
            <p className="mt-1 text-sm text-neutral-500">Novo saldo: {brl(result.balanceCents)}</p>
            <Button size="lg" className="mt-8 w-full" onClick={reset}>Próxima venda</Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Countdown({ until }: { until: string }) {
  const [left, setLeft] = useState(0);
  const t = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000)));
    tick();
    t.current = setInterval(tick, 1000);
    return () => clearInterval(t.current);
  }, [until]);
  const m = String(Math.floor(left / 60)).padStart(2, '0');
  const s = String(left % 60).padStart(2, '0');
  return <p className={`mt-2 text-xs ${left < 120 ? 'text-rubi font-semibold' : 'text-amber-800'}`}>{left ? `expira em ${m}:${s}` : 'Código expirado, cancele e gere outro'}</p>;
}
