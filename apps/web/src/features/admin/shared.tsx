import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Card } from '@/components/ui/misc';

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

/** Values that need no column name beside them on phones. */
const SELF_EVIDENT = new Set(['Status', 'Price', 'Amount']);

export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="min-w-0 max-w-full sm:overflow-x-auto">
      {/* On phones each row becomes a two-line list item; its middle cells then carry their column name (index.css). */}
      <table className="stack-table w-full text-left text-sm" style={Object.fromEntries(head.map((h, i) => [`--col-${i + 1}`, h && !SELF_EVIDENT.has(h) ? `"${h}"` : 'none'])) as CSSProperties}>
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line text-xs text-muted">
          <tr>{head.map((h, index) => <th key={index} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{h || <span className="sr-only">Actions</span>}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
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
  const confirm = useConfirm();

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);

  async function dismiss() {
    if (busy) return;
    if (dirty) {
      const ok = await confirm({
        title: 'Discard unsaved changes?',
        description: 'You have unsaved changes in this form. Closing now will discard them.',
        confirmLabel: 'Discard changes',
        cancelLabel: 'Keep editing',
        tone: 'warn',
      });
      if (!ok) return;
    }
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

export const ADMIN_PAGE_SIZE = 20;

export function ListPages({ page, hasNext, onPage, pages }: { page: number; hasNext: boolean; onPage: (page: number) => void; pages?: number }) {
  if (!page && !hasNext) return null;
  // Lists without a count fetch one extra row, so only the next page is known.
  const end = Math.max(page + 1, pages ?? page + (hasNext ? 2 : 1));
  const start = Math.max(0, Math.min(page - 2, end - 5));
  return (
    <nav aria-label="List pages" className="mt-4 flex flex-wrap items-center justify-center gap-1 border-t border-line pt-4 text-sm text-muted">
      <Button size="sm" variant="secondary" aria-label="Previous" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden className="size-4" /><span className="hidden sm:inline">Previous</span></Button>
      <span className="sr-only" aria-live="polite">Page {page + 1}</span>
      {Array.from({ length: Math.min(5, end - start) }, (_, i) => start + i).map((n) => (
        <button key={n} type="button" aria-label={`Page ${n + 1}`} aria-current={n === page ? 'page' : undefined}
          className="min-h-10 min-w-9 cursor-pointer rounded-lg px-1 font-medium tabular-nums hover:bg-surface-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
          onClick={() => { if (n !== page) onPage(n); }}>{n + 1}</button>
      ))}
      <Button size="sm" variant="secondary" aria-label="Next" disabled={!hasNext} onClick={() => onPage(page + 1)}><span className="hidden sm:inline">Next</span><ChevronRight aria-hidden className="size-4" /></Button>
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
