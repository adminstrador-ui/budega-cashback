'use client';
import { useEffect, useState } from 'react';

export function useStore() {
  const [store, setStore] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    const raw = localStorage.getItem('budega:store');
    if (raw) setStore(JSON.parse(raw));
  }, []);
  return store;
}
