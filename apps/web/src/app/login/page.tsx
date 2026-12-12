'use client';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Button, Card, ErrorText, Input, Label } from '@/components/ui';
import { api } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const r = await api('/auth/admin/login', { body: { email, password } });
      localStorage.setItem('budega:admin', r.token);
      localStorage.setItem('budega:store', JSON.stringify(r.stores[0]));
      localStorage.setItem('budega:user', JSON.stringify(r.user));
      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-bordo p-6">
      <div className="w-full max-w-sm">
        <img src="/logo.png" alt="Budega Conveniência" className="mx-auto mb-8 w-56" />
        <Card className="p-6">
          <h1 className="text-xl font-bold text-bordo">Entrar no painel</h1>
          <p className="mb-5 text-sm text-neutral-500">Cashback da sua loja, em tempo real.</p>
          <form onSubmit={submit} className="space-y-4">
            <div><Label>E-mail</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div><Label>Senha</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={loading}>{loading ? 'Entrando…' : 'Entrar'}</Button>
          </form>
        </Card>
        <p className="mt-6 text-center text-sm text-white/60">
          Operador do caixa? <a href="/balcao" className="font-semibold text-ouro">Abrir Balcão</a>
        </p>
      </div>
    </main>
  );
}
