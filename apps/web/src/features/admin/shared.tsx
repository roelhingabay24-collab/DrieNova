import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Card } from '@/components/ui/misc';

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-base font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </Card>
  );
}

export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line text-xs text-muted">
          <tr>{head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

/** Inline confirm with a mandatory audit reason, used for every access-changing admin action. */
export function ReasonAction({ label, onConfirm, variant = 'secondary', busy }: {
  label: string; onConfirm: (reason: string) => void; variant?: 'secondary' | 'danger' | 'primary'; busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <Button size="sm" variant={variant} onClick={() => setOpen(true)}>{label}</Button>;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length >= 5) { onConfirm(reason.trim()); setOpen(false); setReason(''); } }}>
      <TextField label={`Reason for “${label.toLowerCase()}”`} value={reason} onChange={(e) => setReason(e.target.value)} hint="Saved in the audit log. 5+ characters." autoFocus className="min-w-56" />
      <Button size="sm" type="submit" variant={variant} loading={busy} disabled={reason.trim().length < 5}>Confirm</Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  );
}
