import { formatDate, formatDateTime, formatMinor, parsePesoToMinor } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/field';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { db, friendlyError } from '@/lib/supabase';
import { paymentCode, paymentError } from '@/features/payments/provider';
import { logoUrl, MethodLogo, methodSubtitle, qrUrl, TransferDetails, type AccountSnapshot, type PaymentAccount } from '@/features/payments/parts';
import { ReasonAction, Section, Table } from './shared';

// ------------------------------------------------------------------ payment review

type Status = 'submitted' | 'approved' | 'rejected';

interface ReviewRow {
  id: string; status: Status; reference_number: string; amount_minor: number; paid_on: string; receipt_path: string;
  review_note: string | null; reviewed_at: string | null; created_at: string; user_id: string; remarks: string | null;
  /** The account exactly as the buyer saw it when paying. */
  account_snapshot: AccountSnapshot | null;
  payment_accounts: { label: string; account_number: string } | null;
  orders: { id: string; status: string; total_minor: number; order_items: { title_snapshot: string; product_kind: string }[] } | null;
  buyer?: string;
}

const statusTone = { submitted: 'warn', approved: 'long', rejected: 'short' } as const;
const statusLabel = { submitted: 'To review', approved: 'Approved', rejected: 'Rejected' } as const;

async function openReceipt(path: string) {
  const { data, error } = await db().storage.from('payment-receipts').createSignedUrl(path, 120);
  if (error || !data) throw new Error('The receipt could not be opened.');
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
}

function SubmissionCard({ s, onDone }: { s: ReviewRow; onDone: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const review = useMutation({
    mutationFn: async ({ approve, note }: { approve: boolean; note: string }) => {
      const { error } = await db().rpc('admin_review_payment', { p_submission_id: s.id, p_approve: approve, p_note: note });
      if (error) throw new Error(paymentError(error.message));
    },
    onSuccess: () => { setMsg(null); onDone(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const item = s.orders?.order_items[0];
  const mismatch = s.orders && s.amount_minor !== s.orders.total_minor;
  const paidTo = s.account_snapshot ?? s.payment_accounts;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{item?.title_snapshot ?? 'Order'} <span className="text-sm font-normal text-muted">· {item?.product_kind}</span></p>
          <p className="text-sm text-muted">{s.buyer ?? 'Member'} · sent {formatDateTime(s.created_at)}</p>
        </div>
        <Badge tone={statusTone[s.status]}>{statusLabel[s.status]}</Badge>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-muted">Paid to</dt><dd>{paidTo?.label} <span className="font-mono text-xs text-muted">{paidTo?.account_number}</span></dd></div>
        <div><dt className="text-xs text-muted">Reference no.</dt><dd className="font-mono">{s.reference_number}</dd></div>
        <div><dt className="text-xs text-muted">Payment code</dt><dd className="font-mono">{s.orders ? paymentCode(s.orders.id) : '—'}</dd></div>
        <div><dt className="text-xs text-muted">Amount</dt><dd className="font-mono tabular">{formatMinor(s.amount_minor)}{mismatch && <span className="text-short"> (order {formatMinor(s.orders!.total_minor)})</span>}</dd></div>
        <div><dt className="text-xs text-muted">Paid on</dt><dd>{formatDate(s.paid_on)}</dd></div>
        <div><dt className="text-xs text-muted">Receipt</dt><dd>
          <button type="button" className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
            onClick={() => openReceipt(s.receipt_path).catch((e: Error) => setMsg(e.message))}>
            Open receipt <ExternalLink aria-hidden className="size-3.5" />
          </button>
        </dd></div>
      </dl>
      {s.remarks && <p className="mt-3 text-sm"><span className="text-muted">Buyer's remarks:</span> {s.remarks}</p>}
      {s.review_note && <p className="mt-3 text-sm"><span className="text-muted">Note:</span> {s.review_note}{s.reviewed_at && <span className="text-muted"> · {formatDateTime(s.reviewed_at)}</span>}</p>}
      {msg && <Notice kind="error" className="mt-3">{msg}</Notice>}
      {s.status === 'submitted' && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <ReasonAction label="Approve" variant="primary" busy={review.isPending} onConfirm={(note) => review.mutate({ approve: true, note })} />
          <ReasonAction label="Reject" variant="danger" busy={review.isPending} onConfirm={(note) => review.mutate({ approve: false, note })} />
          <p className="basis-full text-xs text-muted">Check the amount and reference number against your bank or e-wallet statement first. Approving opens access immediately. The rejection note is shown to the member.</p>
        </div>
      )}
    </Card>
  );
}

function ReviewQueue() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Status>('submitted');
  const rows = useQuery({
    queryKey: ['admin-payments', tab],
    queryFn: async () => {
      const { data, error } = await db().from('payment_submissions')
        .select('id, status, reference_number, amount_minor, paid_on, receipt_path, review_note, reviewed_at, created_at, user_id, remarks, account_snapshot, payment_accounts(label, account_number), orders(id, status, total_minor, order_items(title_snapshot, product_kind))')
        .eq('status', tab).order('created_at', { ascending: tab === 'submitted' }).limit(50);
      if (error) throw error;
      const list = data as unknown as ReviewRow[];
      const ids = [...new Set(list.map((r) => r.user_id))];
      if (ids.length) {
        const { data: people } = await db().from('profiles').select('id, display_name').in('id', ids);
        const names = new Map((people ?? []).map((p) => [p.id as string, p.display_name as string]));
        list.forEach((r) => { r.buyer = names.get(r.user_id); });
      }
      return list;
    },
  });
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Payment status" className="flex gap-1 border-b border-line">
        {(['submitted', 'approved', 'rejected'] as const).map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t ? 'border-accent font-medium text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
            {statusLabel[t]}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {rows.isPending ? <LoadingBlock /> : rows.isError ? <ErrorNotice error={rows.error} /> : rows.data.length === 0 ? (
          <EmptyState title={tab === 'submitted' ? 'Nothing to review' : `No ${statusLabel[tab].toLowerCase()} payments`}>
            {tab === 'submitted' ? 'Payment proofs sent by members appear here, oldest first.' : null}
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {rows.data.map((s) => <SubmissionCard key={s.id} s={s} onDone={() => void qc.invalidateQueries({ queryKey: ['admin-payments'] })} />)}
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ payment methods

const blankAccount = {
  id: '', kind: 'bank', label: '', account_name: '', account_number: '', instructions: '', sort_order: '0', enabled: false,
  qr_path: null as string | null, logo_path: null as string | null,
};
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Uploads a new image under prefix/. Old files stay in storage: past orders' snapshots still point at them. */
async function uploadImage(file: File, prefix: 'payment-qr' | 'payment-logos', what: string) {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error(`The ${what} must be a PNG, JPG or WebP image.`);
  if (file.size > 2 * 1024 * 1024) throw new Error(`The ${what} must be 2 MB or smaller.`);
  const path = `${prefix}/${crypto.randomUUID()}.${file.type.split('/')[1]}`;
  const up = await db().storage.from('public-assets').upload(path, file, { contentType: file.type });
  if (up.error) throw new Error(`The ${what} could not be uploaded.`);
  return path;
}

/** A local preview URL for a picked file, released when the file changes. */
function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

function ImageControl({ label, path, file, onFile, onRemove, hint }: {
  label: string; path: string | null; file: File | null; onFile: (f: File | null) => void; onRemove: () => void; hint: string;
}) {
  const has = Boolean(path || file);
  return (
    <div className="space-y-1.5">
      <TextField label={has ? `Replace ${label.toLowerCase()}` : label} type="file" accept={IMAGE_TYPES.join(',')}
        key={file ? 'picked' : path ?? 'none'} onChange={(e) => onFile(e.target.files?.[0] ?? null)} hint={hint} />
      {has && (
        <Button size="sm" variant="ghost" onClick={() => { onFile(null); onRemove(); }}>
          <Trash2 aria-hidden className="size-3.5" /> Remove {label.toLowerCase()}
        </Button>
      )}
    </div>
  );
}

function MethodPreview({ f, qrSrc, logoSrc }: { f: typeof blankAccount; qrSrc: string | null; logoSrc: string | null }) {
  const account = { ...f, kind: f.kind as PaymentAccount['kind'], label: f.label || 'Method name', account_name: f.account_name || 'Account name', account_number: f.account_number || '—' };
  return (
    <section className="space-y-3" aria-label="Checkout preview">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">Buyer preview</p>
      <div className="flex items-center gap-3 rounded-xl border-2 border-accent bg-accent-soft/40 p-3">
        <MethodLogo account={account} src={logoSrc} />
        <div className="min-w-0">
          <p className="font-medium">{account.label}</p>
          <p className="text-xs text-muted">{methodSubtitle({ kind: account.kind, qr_path: qrSrc })}</p>
        </div>
      </div>
      <TransferDetails account={account} amountMinor={49900} code="DN-PREVIEW" qrSrc={qrSrc} logoSrc={logoSrc} />
      <p className="text-xs text-muted">Sample amount and reference. {f.enabled ? 'Shown to buyers after you save.' : 'Hidden from buyers until you tick “Show to buyers”.'}</p>
    </section>
  );
}

function AccountsManager() {
  const qc = useQueryClient();
  const accounts = useQuery({
    queryKey: ['admin-payment-accounts'],
    queryFn: async () => {
      const { data, error } = await db().from('payment_accounts').select('*').order('sort_order').order('label');
      if (error) throw error;
      return data as PaymentAccount[];
    },
  });
  const [f, setF] = useState(blankAccount);
  const [qr, setQr] = useState<File | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const qrLocal = useObjectUrl(qr);
  const logoLocal = useObjectUrl(logo);
  const reset = () => { setF(blankAccount); setQr(null); setLogo(null); };

  const save = useMutation({
    mutationFn: async () => {
      const qr_path = qr ? await uploadImage(qr, 'payment-qr', 'QR image') : f.qr_path;
      const logo_path = logo ? await uploadImage(logo, 'payment-logos', 'logo') : f.logo_path;
      const row = {
        kind: f.kind, label: f.label.trim(), account_name: f.account_name.trim(), account_number: f.account_number.trim(),
        instructions: f.instructions.trim(), sort_order: Number(f.sort_order) || 0, enabled: f.enabled, qr_path, logo_path,
      };
      const { error } = f.id ? await db().from('payment_accounts').update(row).eq('id', f.id) : await db().from('payment_accounts').insert(row);
      if (error) throw new Error(friendlyError(error));
    },
    onSuccess: () => {
      setMsg({ kind: 'success', text: f.id ? 'Payment method updated. Orders already paid keep the details they were paid with.' : 'Payment method added.' });
      reset();
      void qc.invalidateQueries({ queryKey: ['admin-payment-accounts'] });
      void qc.invalidateQueries({ queryKey: ['admin-payment-history'] });
    },
    onError: (e) => setMsg({ kind: 'error', text: (e as Error).message }),
  });

  async function toggle(a: PaymentAccount) {
    const { error } = await db().from('payment_accounts').update({ enabled: !a.enabled }).eq('id', a.id);
    setMsg(error ? { kind: 'error', text: friendlyError(error) } : null);
    void qc.invalidateQueries({ queryKey: ['admin-payment-accounts'] });
    void qc.invalidateQueries({ queryKey: ['admin-payment-history'] });
  }

  const qrSrc = qr ? qrLocal : qrUrl(f.qr_path);
  const logoSrc = logo ? logoLocal : logoUrl(f.logo_path);

  return (
    <div className="space-y-6">
      <Section title="Payment methods">
        {accounts.isPending ? <LoadingBlock /> : accounts.isError ? <ErrorNotice error={accounts.error} /> : accounts.data.length === 0 ? (
          <EmptyState title="No payment methods yet">Add the bank or e-wallet account members should pay into. Buyers cannot pay until one is shown.</EmptyState>
        ) : (
          <Table caption="Payment methods" head={['Method', 'Number', 'QR', 'Status', '']}>
            {accounts.data.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <MethodLogo account={a} size="sm" />
                    <div><span className="font-medium">{a.label}</span><span className="block text-xs text-muted">{a.account_name} · {a.kind === 'bank' ? 'Bank' : 'E-wallet'}</span></div>
                  </div>
                </td>
                <td className="px-3 py-2.5 font-mono text-sm">{a.account_number}</td>
                <td className="px-3 py-2.5">{a.qr_path ? <img src={qrUrl(a.qr_path)!} alt={`QR code for ${a.label}`} width={40} height={40} className="size-10 rounded border border-line bg-white object-contain" /> : <span className="text-xs text-muted">None</span>}</td>
                <td className="px-3 py-2.5"><Button size="sm" variant={a.enabled ? 'secondary' : 'ghost'} aria-pressed={a.enabled} onClick={() => toggle(a)}>{a.enabled ? 'Shown to buyers' : 'Hidden'}</Button></td>
                <td className="px-3 py-2.5 text-right">
                  <Button size="sm" variant="ghost" aria-label={`Edit ${a.label}`} onClick={() => {
                    setF({ id: a.id, kind: a.kind, label: a.label, account_name: a.account_name, account_number: a.account_number, instructions: a.instructions, sort_order: String(a.sort_order), enabled: a.enabled, qr_path: a.qr_path, logo_path: a.logo_path ?? null });
                    setQr(null); setLogo(null); setMsg(null);
                  }}>Edit</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <p className="mt-4 text-xs text-muted">Methods are never deleted, and replaced QR codes and logos are kept, so every past order still shows the exact details the buyer paid to. Hide a method to stop offering it.</p>
      </Section>

      <Section title={f.id ? `Edit ${f.label || 'payment method'}` : 'Add payment method'}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="bank">Bank</option><option value="ewallet">E-wallet</option></SelectField>
              <TextField label="Order" type="number" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} hint="Lower shows first." />
            </div>
            <TextField label="Name shown to buyers" value={f.label} required minLength={2} maxLength={60} onChange={(e) => setF({ ...f, label: e.target.value })} hint="e.g. BDO Savings, GCash" />
            <TextField label="Account name" value={f.account_name} required minLength={2} maxLength={100} onChange={(e) => setF({ ...f, account_name: e.target.value })} />
            <TextField label={f.kind === 'bank' ? 'Account number' : 'Mobile number'} value={f.account_number} required minLength={4} maxLength={40} onChange={(e) => setF({ ...f, account_number: e.target.value })} />
            <TextArea label="Instructions" value={f.instructions} maxLength={500} rows={3} onChange={(e) => setF({ ...f, instructions: e.target.value })} hint="Optional. e.g. InstaPay and PESONet accepted." />
            <ImageControl label="Logo" path={f.logo_path} file={logo} onFile={setLogo} onRemove={() => setF({ ...f, logo_path: null })}
              hint="Optional. Square works best. PNG, JPG or WebP, up to 2 MB." />
            <ImageControl label="QR code" path={f.qr_path} file={qr} onFile={setQr} onRemove={() => setF({ ...f, qr_path: null })}
              hint="Optional. The static QR from your bank or e-wallet app. PNG, JPG or WebP, up to 2 MB." />
            <Checkbox label="Show to buyers" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" loading={save.isPending}>{f.id ? 'Save method' : 'Add method'}</Button>
              {f.id && <Button variant="ghost" onClick={reset}>Cancel</Button>}
            </div>
          </form>
          <MethodPreview f={f} qrSrc={qrSrc} logoSrc={logoSrc} />
        </div>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ checkout settings and history

const CHECKOUT_KEYS = ['manual_order_ttl_hours', 'payment_review_eta', 'payment_checkout_note'] as const;
type CheckoutKey = (typeof CHECKOUT_KEYS)[number];
const settingLabel: Record<CheckoutKey, string> = {
  manual_order_ttl_hours: 'Payment window (hours)', payment_review_eta: 'Estimated approval time', payment_checkout_note: 'Verification note',
};

function CheckoutSettings() {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ['admin-checkout-settings'],
    queryFn: async () => {
      const { data, error } = await db().from('settings').select('key, value').in('key', [...CHECKOUT_KEYS]);
      if (error) throw error;
      return Object.fromEntries((data as { key: CheckoutKey; value: unknown }[]).map((r) => [r.key, r.value])) as Partial<Record<CheckoutKey, unknown>>;
    },
  });
  return (
    <Section title="Checkout settings">
      {settings.isPending ? <LoadingBlock /> : settings.isError ? <ErrorNotice error={settings.error} /> : (
        <CheckoutSettingsForm key={JSON.stringify(settings.data)} initial={settings.data}
          onSaved={() => { void qc.invalidateQueries({ queryKey: ['admin-checkout-settings'] }); void qc.invalidateQueries({ queryKey: ['admin-payment-history'] }); }} />
      )}
    </Section>
  );
}

function CheckoutSettingsForm({ initial, onSaved }: { initial: Partial<Record<CheckoutKey, unknown>>; onSaved: () => void }) {
  const [f, setF] = useState({
    manual_order_ttl_hours: String(initial.manual_order_ttl_hours ?? 72),
    payment_review_eta: String(initial.payment_review_eta ?? ''),
    payment_checkout_note: String(initial.payment_checkout_note ?? ''),
  });
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const hours = Number(f.manual_order_ttl_hours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw new Error('The payment window must be a whole number of hours from 1 to 720.');
      const values: Record<CheckoutKey, unknown> = { manual_order_ttl_hours: hours, payment_review_eta: f.payment_review_eta.trim(), payment_checkout_note: f.payment_checkout_note.trim() };
      for (const key of CHECKOUT_KEYS) {
        if (JSON.stringify(values[key]) === JSON.stringify(initial[key])) continue;
        const { error } = await db().from('settings').update({ value: values[key] }).eq('key', key);
        if (error) throw new Error(`${settingLabel[key]}: ${friendlyError(error)}`);
      }
    },
    onSuccess: () => { setMsg({ kind: 'success', text: 'Checkout settings saved. Open orders keep their deadline; new orders use the new window.' }); onSaved(); },
    onError: (e) => setMsg({ kind: 'error', text: (e as Error).message }),
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={settingLabel.manual_order_ttl_hours} type="number" min={1} max={720} required value={f.manual_order_ttl_hours}
          onChange={(e) => setF({ ...f, manual_order_ttl_hours: e.target.value })} hint="How long a buyer has to pay before the order closes." />
        <TextField label={settingLabel.payment_review_eta} required minLength={3} maxLength={60} value={f.payment_review_eta}
          onChange={(e) => setF({ ...f, payment_review_eta: e.target.value })} hint="Shown in the order summary, e.g. Within 1 business day." />
      </div>
      <TextArea label={settingLabel.payment_checkout_note} rows={3} maxLength={500} value={f.payment_checkout_note}
        onChange={(e) => setF({ ...f, payment_checkout_note: e.target.value })} hint="Shown under “Wait for admin verification” at checkout." />
      <div className="rounded-lg border border-line bg-surface-2/40 p-3 text-sm">
        <p className="font-medium">Verification method: manual review</p>
        <p className="mt-1 text-muted">An admin with two-step verification checks each transfer against the bank or e-wallet statement, then approves it. A receipt alone is never treated as proof that money arrived. Automatic confirmation needs an official notification source, which personal accounts and static QR codes do not provide.</p>
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <Button type="submit" loading={save.isPending}>Save checkout settings</Button>
    </form>
  );
}

interface HistoryRow { id: number; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; changes: Record<string, unknown>; created_at: string }

const FIELD_NAMES: Record<string, string> = {
  label: 'Name', account_name: 'Account name', account_number: 'Number', kind: 'Type', qr_path: 'QR code', logo_path: 'Logo',
  instructions: 'Instructions', enabled: 'Shown to buyers', sort_order: 'Order', value: 'Value',
};
const showValue = (k: string, v: unknown) => {
  if (v === null || v === undefined || v === '') return 'none';
  if (k === 'qr_path' || k === 'logo_path') return 'image';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

function describeChange(r: HistoryRow, names: Map<string, string>) {
  const subject = r.entity_type === 'settings' ? settingLabel[r.entity_id as CheckoutKey] ?? r.entity_id : names.get(r.entity_id ?? '') ?? 'Payment method';
  if (r.action === 'insert') return { subject, detail: r.entity_type === 'settings' ? 'Created' : 'Added' };
  if (r.action === 'delete') return { subject, detail: 'Deleted' };
  const parts = Object.entries(r.changes).filter(([k]) => k !== 'updated_at').map(([k, c]) => {
    const { from, to } = (c ?? {}) as { from?: unknown; to?: unknown };
    if (k === 'qr_path' || k === 'logo_path') return `${FIELD_NAMES[k]} ${to ? (from ? 'replaced' : 'added') : 'removed'}`;
    const change = `${showValue(k, from)} → ${showValue(k, to)}`;
    return k === 'value' ? change : `${FIELD_NAMES[k] ?? k}: ${change}`;
  });
  return { subject, detail: parts.join('; ') || 'Updated' };
}

function ConfigHistory() {
  const history = useQuery({
    queryKey: ['admin-payment-history'],
    queryFn: async () => {
      const [{ data, error }, accounts] = await Promise.all([
        db().from('audit_logs').select('id, actor_id, action, entity_type, entity_id, changes, created_at')
          .in('entity_type', ['payment_accounts', 'settings']).order('id', { ascending: false }).limit(100),
        db().from('payment_accounts').select('id, label'),
      ]);
      if (error) throw error;
      const rows = (data as HistoryRow[]).filter((r) => r.entity_type === 'payment_accounts' || CHECKOUT_KEYS.includes(r.entity_id as CheckoutKey)).slice(0, 30);
      const names = new Map((accounts.data ?? []).map((a) => [a.id as string, a.label as string]));
      return rows.map((r) => ({ ...r, ...describeChange(r, names) }));
    },
  });
  return (
    <Section title="Configuration history">
      {history.isPending ? <LoadingBlock /> : history.isError ? <ErrorNotice error={history.error} /> : history.data.length === 0 ? (
        <EmptyState title="No changes yet">Changes to payment methods and checkout settings are listed here.</EmptyState>
      ) : (
        <ol className="divide-y divide-line">
          {history.data.map((r) => (
            <li key={r.id} className="py-2.5 text-sm">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">{r.subject}</span>
                <time dateTime={r.created_at} className="text-xs text-muted tabular">{formatDateTime(r.created_at)}</time>
              </p>
              <p className="mt-0.5 break-words text-muted">{r.detail}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-muted">The full record, including who made each change, is in the audit log.</p>
    </Section>
  );
}

export function AdminPaymentsPage() {
  return (
    <>
      <PageHeader eyebrow="Commerce" title="Payments">
        Members pay by bank transfer or e-wallet and send a receipt. Approve a payment only after it shows on your statement; approval opens the course or membership at once.
      </PageHeader>
      <div className="space-y-10">
        <ReviewQueue />
        <AccountsManager />
        <div className="grid gap-6 xl:grid-cols-2">
          <CheckoutSettings />
          <ConfigHistory />
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ plans

interface Plan {
  id: string; slug: string; name: string; description: string; price_minor: number; duration_days: number;
  includes_trade_feed: boolean; includes_community: boolean; enabled: boolean;
}

function PlanEditor({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const [f, setF] = useState({
    name: plan.name, description: plan.description, price: (plan.price_minor / 100).toFixed(2), days: String(plan.duration_days),
    feed: plan.includes_trade_feed, community: plan.includes_community, enabled: plan.enabled,
  });
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const price_minor = parsePesoToMinor(f.price);
      const days = Number(f.days);
      if (price_minor === null) throw new Error('Enter a peso amount.');
      if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error('Duration must be a whole number of days from 1 to 366.');
      const { error } = await db().from('plans').update({
        name: f.name.trim(), description: f.description.trim(), price_minor, duration_days: days,
        includes_trade_feed: f.feed, includes_community: f.community, enabled: f.enabled,
      }).eq('id', plan.id);
      if (error) throw new Error(friendlyError(error));
    },
    onSuccess: () => { setMsg({ kind: 'success', text: 'Plan saved. New prices apply to new orders only.' }); onSaved(); },
    onError: (e) => setMsg({ kind: 'error', text: (e as Error).message }),
  });
  return (
    <Section title={plan.name} actions={<Badge tone={plan.enabled ? 'long' : 'neutral'}>{plan.enabled ? 'On sale' : 'Hidden'}</Badge>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <TextField label="Name" value={f.name} required minLength={2} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Price (PHP)" value={f.price} inputMode="decimal" required onChange={(e) => setF({ ...f, price: e.target.value })} />
          <TextField label="Duration (days)" type="number" min={1} max={366} value={f.days} required onChange={(e) => setF({ ...f, days: e.target.value })} />
        </div>
        <TextArea label="Description" className="sm:col-span-2" value={f.description} maxLength={2000} rows={3} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <div className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2">
          <Checkbox label="Includes the trading journal" checked={f.feed} onChange={(e) => setF({ ...f, feed: e.target.checked })} />
          <Checkbox label="Includes community" checked={f.community} onChange={(e) => setF({ ...f, community: e.target.checked })} />
          <Checkbox label="On sale" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
        </div>
        {msg && <Notice kind={msg.kind} className="sm:col-span-2">{msg.text}</Notice>}
        <div className="sm:col-span-2"><Button type="submit" loading={save.isPending}>Save plan</Button></div>
      </form>
    </Section>
  );
}

export function AdminPlansPage() {
  const qc = useQueryClient();
  const plans = useQuery({
    queryKey: ['admin-plans'],
    queryFn: async () => {
      const { data, error } = await db().from('plans').select('*').order('price_minor');
      if (error) throw error;
      return data as Plan[];
    },
  });
  return (
    <>
      <PageHeader eyebrow="Commerce" title="Membership plans">
        Set each plan's price and how many days it lasts. Renewing adds the days to the end of the current membership. Discounts are set under Promotions.
      </PageHeader>
      {plans.isPending ? <LoadingBlock /> : plans.isError ? <ErrorNotice error={plans.error} /> : plans.data.length === 0 ? (
        <EmptyState title="No plans">Plans are created in the database seed.</EmptyState>
      ) : (
        <div className="space-y-4">
          {plans.data.map((p) => <PlanEditor key={`${p.id}-${p.price_minor}-${p.duration_days}-${p.enabled}`} plan={p} onSaved={() => void qc.invalidateQueries({ queryKey: ['admin-plans'] })} />)}
        </div>
      )}
    </>
  );
}
