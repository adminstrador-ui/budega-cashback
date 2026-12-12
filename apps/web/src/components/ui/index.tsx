'use client';
import { ButtonHTMLAttributes, forwardRef, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/api';

type Variant = 'primary' | 'secondary' | 'ghost' | 'gold';
const variants: Record<Variant, string> = {
  primary: 'bg-rubi text-white hover:bg-rubi-600 shadow-sm',
  secondary: 'bg-white text-bordo border border-bordo-100 hover:bg-bordo-50',
  ghost: 'text-bordo hover:bg-bordo-50',
  gold: 'bg-ouro text-bordo-900 hover:brightness-95 shadow-sm',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'lg' }>(
  ({ className, variant = 'primary', size = 'md', ...p }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none',
        size === 'lg' ? 'h-14 px-6 text-lg' : 'h-10 px-4 text-sm',
        variants[variant], className,
      )}
      {...p}
    />
  ),
);
Button.displayName = 'Button';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-[15px] outline-none transition focus:border-rubi focus:ring-4 focus:ring-rubi/10 dark:bg-neutral-900 dark:border-neutral-700',
      className,
    )}
    {...p}
  />
));
Input.displayName = 'Input';

export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,.04)] dark:bg-neutral-900 dark:border-neutral-800', className)} {...p} />
);

export const Label = ({ children, hint }: { children: ReactNode; hint?: string }) => (
  <label className="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
    {children}
    {hint && <span className="ml-1 font-normal text-neutral-400">{hint}</span>}
  </label>
);

export const Badge = ({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'red' | 'gold' }) => {
  const tones = {
    neutral: 'bg-neutral-100 text-neutral-700',
    green: 'bg-emerald-50 text-emerald-700',
    red: 'bg-red-50 text-rubi',
    gold: 'bg-ouro-100 text-amber-800',
  };
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>;
};

export const Stat = ({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) => (
  <Card className={cn(accent && 'bg-bordo text-white border-bordo')}>
    <p className={cn('text-sm', accent ? 'text-white/70' : 'text-neutral-500')}>{label}</p>
    <p className="mt-1 font-display text-3xl font-bold tracking-tight">{value}</p>
    {hint && <p className={cn('mt-1 text-xs', accent ? 'text-ouro' : 'text-neutral-400')}>{hint}</p>}
  </Card>
);

export const ErrorText = ({ children }: { children?: ReactNode }) =>
  children ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-rubi">{children}</p> : null;
