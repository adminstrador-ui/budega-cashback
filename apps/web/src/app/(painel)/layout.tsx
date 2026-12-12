'use client';
import { BarChart3, ClipboardCheck, LogOut, Settings2, Store, Users, UserCog } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/api';

const NAV = [
  { href: '/dashboard', label: 'Visão geral', icon: BarChart3 },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/conferencia', label: 'Conferência', icon: ClipboardCheck },
  { href: '/configuracoes', label: 'Regras e configurações', icon: Settings2 },
  { href: '/operadores', label: 'Operadores', icon: UserCog },
];

export default function PainelLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem('budega:admin')) router.replace('/login');
    else setReady(true);
  }, [router]);

  if (!ready) return null;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-bordo p-4 text-white md:flex">
        <img src="/logo.png" alt="Budega" className="mb-8 mt-2 w-40 self-center" />
        <nav className="flex-1 space-y-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                path.startsWith(href) ? 'bg-white/10 text-ouro' : 'text-white/75 hover:bg-white/5 hover:text-white',
              )}
            >
              <Icon size={18} /> {label}
            </Link>
          ))}
        </nav>
        <Link href="/balcao" className="mb-2 flex items-center gap-3 rounded-xl bg-ouro px-3 py-2.5 text-sm font-semibold text-bordo-900">
          <Store size={18} /> Abrir Balcão
        </Link>
        <button
          onClick={() => { localStorage.removeItem('budega:admin'); router.replace('/login'); }}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/60 hover:text-white"
        >
          <LogOut size={18} /> Sair
        </button>
      </aside>
      <main className="flex-1 p-5 md:p-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
