import { Check, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Card } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { useMediaQuery } from '@/lib/use-media-query';

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-base font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </Card>
  );
}

export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const node = frame.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setScrolls(node.scrollWidth > node.clientWidth));
    observer.observe(node);
    observer.observe(node.firstElementChild!);
    return () => observer.disconnect();
  }, []);
  // A table wider than the screen can be scrolled with the keyboard too.
  return (
    <div ref={frame} className="min-w-0 max-w-full overflow-x-auto" {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-label': `${caption}, scrolls sideways` } : {})}>
      <table className="w-full text-left text-sm max-sm:[&_:is(th,td)]:px-2">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line text-xs text-muted">
          <tr>{head.map((h, index) => <th key={index} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line [&>tr]:transition-colors [&>tr]:hover:bg-surface-2/50">{children}</tbody>
      </table>
    </div>
  );
}

export function EditorDialog({ title, description, onDismiss, children, busy = false, dirty = false, wide = false, narrow = false, footer }: {
  title: string; description?: ReactNode; onDismiss: () => void; children: ReactNode;
  busy?: boolean; dirty?: boolean; wide?: boolean; /** For short forms such as a password change. */ narrow?: boolean; footer?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const confirmDiscard = useDiscardConfirm();

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);

  async function dismiss() {
    if (busy) return;
    if (dirty && !await confirmDiscard()) return;
    dialog.current?.close();
    onDismiss();
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); void dismiss(); }}
      className={`motion-pop m-auto max-h-none w-[calc(100%-1rem)] ${wide ? 'max-w-[64rem]' : narrow ? 'max-w-[28rem]' : 'max-w-[42rem]'} overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-shade/25 backdrop:bg-black/55 sm:w-[calc(100%-2rem)]`}>
      <div className="flex max-h-[calc(100dvh-1rem-2px)] flex-col sm:max-h-[calc(100dvh-2rem-2px)]">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-line px-4 py-2 sm:px-6">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight wrap-anywhere sm:text-xl">{title}</h2>
          <button type="button" aria-label="Close dialog" disabled={busy} onClick={() => void dismiss()}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40">
            <X aria-hidden className="size-5" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {description && <div id={descriptionId} className="mb-4 text-sm text-muted wrap-anywhere">{description}</div>}
          {children}
        </div>
        {footer && <footer className="flex shrink-0 flex-wrap gap-2 border-t border-line px-4 py-3 sm:px-6">{footer}</footer>}
      </div>
    </dialog>
  );
}

/**
 * Details of the selected row. On wide screens it sits beside the list, so staff keep their place in the queue;
 * on smaller screens it is the usual modal dialog.
 */
export function DetailPanel(props: { title: string; onDismiss: () => void; children: ReactNode; busy?: boolean; dirty?: boolean }) {
  return useMediaQuery(WIDE) ? <SidePanel {...props} /> : <EditorDialog {...props} />;
}
const WIDE = '(min-width: 80rem)';

function SidePanel({ title, onDismiss, children, busy = false, dirty = false }: { title: string; onDismiss: () => void; children: ReactNode; busy?: boolean; dirty?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const confirmDiscard = useDiscardConfirm();
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const node = panel.current;
    node?.focus({ preventScroll: true });
    return () => {
      const now = document.activeElement;
      if (opener?.isConnected && (!now || now === document.body || node?.contains(now))) opener.focus({ preventScroll: true });
    };
  }, []);
  async function dismiss() {
    if (!busy && (!dirty || await confirmDiscard())) onDismiss();
  }
  return (
    <div ref={panel} role="dialog" aria-labelledby={titleId} tabIndex={-1}
      onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); void dismiss(); } }}
      className="sticky top-16 flex max-h-[calc(100dvh-16rem)] min-h-64 flex-col overflow-hidden rounded-xl border border-line bg-surface outline-none">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-1.5 pr-2 pl-5">
        <h2 id={titleId} className="text-base font-semibold">{title}</h2>
        <button type="button" aria-label="Close details" disabled={busy} onClick={() => void dismiss()}
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40">
          <X aria-hidden className="size-4" />
        </button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-5">{children}</div>
    </div>
  );
}

/** A list with room for a detail beside it on wide screens. `placeholder` fills that room until a row is chosen. */
export function ListWithDetail({ children, detail, placeholder }: { children: ReactNode; detail: ReactNode; placeholder: string }) {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] xl:items-start">
      <div className="min-w-0">{children}</div>
      {detail || <p className="hidden rounded-xl border border-dashed border-line px-6 py-16 text-center text-sm text-muted xl:block">{placeholder}</p>}
    </div>
  );
}

export function useDiscardConfirm() {
  const confirm = useConfirm();
  return () => confirm({
    title: 'Discard unsaved changes?',
    description: 'You have unsaved changes in this form. Closing now will discard them.',
    confirmLabel: 'Discard changes',
    cancelLabel: 'Keep editing',
    tone: 'warn',
  });
}

/** Underlined views of one page, each with the number of items waiting in it. */
export function ViewTabs<T extends string>({ label, tabs, value, counts = {}, onChange }: {
  label: string; tabs: Record<T, string>; value: T; counts?: Partial<Record<T, number>>; onChange: (value: T) => void;
}) {
  return (
    <nav aria-label={label} className="mb-4 flex flex-wrap gap-x-1 border-b border-line">
      {(Object.keys(tabs) as T[]).map((key) => {
        const count = counts[key];
        return (
          <button key={key} type="button" aria-current={value === key ? 'page' : undefined} onClick={() => onChange(key)}
            className={cn('-mb-px flex min-h-10 cursor-pointer items-center gap-2 border-b-2 px-3 text-sm transition-colors pointer-coarse:min-h-11',
              value === key ? 'border-accent font-semibold text-ink' : 'border-transparent text-muted hover:text-ink')}>
            {tabs[key]}{Boolean(count) && <span className="rounded bg-surface-2 px-1.5 text-xs leading-5 font-medium text-ink tabular-nums">{count}</span>}
          </button>
        );
      })}
    </nav>
  );
}

const DAY = 86_400_000;
/** How long ago something arrived, for queues where the wait matters. */
export function waited(iso: string, now = Date.now()) {
  const days = Math.floor((now - new Date(iso).getTime()) / DAY);
  if (days >= 1) return days === 1 ? '1 day ago' : `${days} days ago`;
  const hours = Math.floor((now - new Date(iso).getTime()) / 3_600_000);
  return hours < 1 ? 'Just now' : hours === 1 ? '1 hour ago' : `${hours} hours ago`;
}

export function CopyButton({ value, label, text }: { value: string; label: string; text?: string }) {
  const [feedback, setFeedback] = useState('');
  const done = feedback === 'Copied';
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Copied');
    } catch {
      setFeedback('Could not copy. Try again.');
    }
  }
  return (
    <>
      <Button size="sm" variant={text ? 'secondary' : 'ghost'} aria-label={label} title={label} onClick={() => void copy()}>
        {done ? <Check aria-hidden className="size-4 text-long" /> : <Copy aria-hidden className="size-4" />}
        {text && (done ? 'Copied' : text)}
      </Button>
      <span className={feedback && !done ? 'block text-xs text-short' : 'sr-only'} role="status">{feedback}</span>
    </>
  );
}

export const ADMIN_PAGE_SIZE = 20;

export function ListPages({ page, hasNext, onPage }: { page: number; hasNext: boolean; onPage: (page: number) => void }) {
  if (!page && !hasNext) return null;
  return (
    <nav aria-label="List pages" className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-4 text-sm text-muted">
      <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden className="size-4" />Previous</Button>
      <span aria-live="polite">Page {page + 1}</span>
      <Button size="sm" variant="secondary" disabled={!hasNext} onClick={() => onPage(page + 1)}>Next<ChevronRight aria-hidden className="size-4" /></Button>
    </nav>
  );
}

/** Inline confirm with a mandatory audit reason, used for every access-changing admin action. */
export function ReasonAction({ label, onConfirm, variant = 'secondary', busy }: {
  label: string; onConfirm: (reason: string) => void; variant?: 'secondary' | 'danger' | 'primary'; busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <Button size="sm" variant={variant} disabled={busy} onClick={() => setOpen(true)}>{label}</Button>;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!busy && reason.trim().length >= 5) { onConfirm(reason.trim()); setOpen(false); setReason(''); } }}>
      <TextField label={`Reason for “${label.toLowerCase()}”`} value={reason} onChange={(e) => setReason(e.target.value)} hint="Saved in the audit log. 5+ characters." autoFocus className="min-w-56" />
      <Button size="sm" type="submit" variant={variant} loading={busy} disabled={reason.trim().length < 5}>Confirm</Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  );
}
