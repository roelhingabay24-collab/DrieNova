import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, XCircle } from 'lucide-react';
import { createContext, useContext, type HTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';
import { friendlyError } from '@/lib/supabase';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl border border-line bg-surface', className)} {...rest} />;
}

type Tone = 'neutral' | 'accent' | 'long' | 'short' | 'warn';
const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent-text',
  long: 'bg-long-soft text-long',
  short: 'bg-short-soft text-short',
  warn: 'bg-warn-soft text-warn',
};

export function Badge({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium', tones[tone], className)} {...rest} />;
}

const noticeIcon = { info: Info, success: CheckCircle2, warn: AlertTriangle, error: XCircle };
const noticeTone = {
  info: 'border-line bg-surface-2 text-ink',
  success: 'border-long/30 bg-long-soft text-ink',
  warn: 'border-warn/30 bg-warn-soft text-ink',
  error: 'border-short/30 bg-short-soft text-ink',
};
const noticeIconTone = { info: 'text-accent-text', success: 'text-long', warn: 'text-warn', error: 'text-short' };

export function Notice({ kind = 'info', title, children, action, className }: {
  kind?: keyof typeof noticeIcon; title?: string; children?: ReactNode; action?: ReactNode; className?: string;
}) {
  const Icon = noticeIcon[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cn('motion-pop flex gap-3 rounded-lg border p-3.5 text-sm', noticeTone[kind], className)}>
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', noticeIconTone[kind])} />
      <div className="flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-muted">{children}</div>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('motion-safe:animate-pulse rounded-lg bg-surface-2', className)} />;
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-12 text-center">
      {icon && <div className="mb-3 text-muted [&_svg]:size-6" aria-hidden>{icon}</div>}
      <p className="text-base font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Set by the member and admin shells: page headers there render as a slim toolbar. */
export const AppShellContext = createContext(false);

export function PageHeader({ eyebrow, title, children, actions, back }: {
  eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode;
  /** Pages one level down: a back arrow before the title, in the app shells. */
  back?: { to: string; label: string };
}) {
  const inApp = useContext(AppShellContext);
  if (inApp) {
    return (
      <>
        <header className="page-bar sticky top-0 z-20 flex min-h-12 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 py-2 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            {back && (
              <Link to={back.to} aria-label={back.label} title={back.label}
                className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-11">
                <ChevronLeft aria-hidden className="size-5" />
              </Link>
            )}
            {eyebrow && <><span className="hidden shrink-0 text-muted sm:inline">{eyebrow}</span><ChevronRight aria-hidden className="hidden size-3.5 shrink-0 text-muted sm:block" /></>}
            <h1 className="min-w-0 text-[17px] leading-tight font-semibold tracking-tight wrap-anywhere lg:text-base">{title}</h1>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
        {children && <div className="page-sub border-b border-line px-4 py-2.5 text-sm leading-relaxed text-muted sm:px-6">{children}</div>}
      </>
    );
  }
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <p className="mb-2 text-sm font-medium text-accent-text">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{title}</h1>
        {children && <div className="mt-3 text-muted">{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = friendlyError(error);
  return (
    <Notice kind="error" title="This could not be loaded" action={onRetry && (
      <button type="button" onClick={onRetry} className="cursor-pointer text-sm font-semibold text-accent-text underline underline-offset-4">Try again</button>
    )}>
      {message}
    </Notice>
  );
}
