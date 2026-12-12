export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3333';

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

/** fetch com token salvo (painel e Balcão guardam tokens separados). */
export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; tokenKey?: 'admin' | 'balcao' } = {},
): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem(`budega:${opts.tokenKey ?? 'admin'}`) : null;
  const res = await fetch(API_URL + path, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem(`budega:${opts.tokenKey ?? 'admin'}`);
    }
    throw new ApiError(err.code ?? 'HTTP', err.message ?? 'Erro de comunicação', res.status);
  }
  const type = res.headers.get('content-type') ?? '';
  return (type.includes('json') ? res.json() : res.text()) as Promise<T>;
}

export const brl = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "32,50" → 3250 */
export const toCents = (v: string) => Math.round(Number(v.replace(/\./g, '').replace(',', '.')) * 100) || 0;

import { twMerge } from 'tailwind-merge';

export const cn = (...c: (string | false | null | undefined)[]) => twMerge(c.filter(Boolean).join(' '));
