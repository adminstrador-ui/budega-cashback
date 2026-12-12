import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Budega Balcão',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Balcão', statusBarStyle: 'black-translucent' },
};

export default function BalcaoLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-bordo">{children}</div>;
}
