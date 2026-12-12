'use client';
import { FormEvent, useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorText, Input, Label } from '@/components/ui';
import { api } from '@/lib/api';
import { useStore } from '@/lib/use-store';

export default function Operadores() {
  const store = useStore();
  const [ops, setOps] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', pin: '' });
  const [err, setErr] = useState('');

  const load = () => store && api(`/admin/stores/${store.id}/operators`).then(setOps);
  useEffect(() => { load(); }, [store]); // eslint-disable-line

  async function add(e: FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await api(`/admin/stores/${store!.id}/operators`, { body: form });
      setForm({ name: '', pin: '' });
      load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold text-bordo">Operadores do caixa</h1>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="p-0">
          <ul className="divide-y">
            {ops.map((o) => (
              <li key={o.id} className="flex items-center justify-between p-4">
                <div>
                  <p className="font-medium">{o.name}</p>
                  <p className="text-xs text-neutral-500">{o.role === 'MANAGER' ? 'Gerente' : 'Caixa'}</p>
                </div>
                {o.active ? (
                  <button className="text-sm text-neutral-400 hover:text-rubi"
                    onClick={async () => { await api(`/admin/stores/${store!.id}/operators/${o.id}`, { method: 'DELETE' }); load(); }}>
                    Desativar
                  </button>
                ) : <Badge>Inativo</Badge>}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Novo operador</h2>
          <form onSubmit={add} className="space-y-3">
            <div><Label>Nome</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div><Label hint="4 a 6 números">PIN</Label><Input inputMode="numeric" maxLength={6} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })} required /></div>
            <ErrorText>{err}</ErrorText>
            <Button className="w-full">Adicionar</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
