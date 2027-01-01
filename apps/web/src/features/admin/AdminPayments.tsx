import { formatDateTime, formatMinor, isoToManila, manilaToIso, parsePesoToMinor, validateSlug, type Plan } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Check, Eye, EyeOff, ImagePlus, Landmark, Plus, QrCode, Smartphone, Sparkles } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { Checkbox, TextArea, TextField } from '@/components/ui/field';
import { ImageUploadCard } from '@/components/ui/image-upload';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { db, friendlyError } from '@/lib/supabase';
import { ReviewQueue } from './PaymentReviewQueue';
import { PlanCoursesDialog } from './PlanCoursesDialog';
import { failedUploadMessage } from './uploadCleanup';
import { logoUrl, MethodLogo, methodSubtitle, qrUrl, TransferDetails, type PaymentAccount } from '@/features/payments/parts';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, Section, Table } from './shared';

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
  const up = await db().storage.from('public-assets').upload(path, file, { cacheControl: '31536000', contentType: file.type });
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

const METHOD_PRESETS: { label: string; kind: PaymentAccount['kind']; instructions: string }[] = [
  { label: 'GCash', kind: 'ewallet', instructions: 'Send via GCash Express Send or InstaPay QR.' },
  { label: 'Maya', kind: 'ewallet', instructions: 'Send via Maya Wallet or QR Ph.' },
  { label: 'BDO Savings', kind: 'bank', instructions: 'InstaPay and PESONet transfers accepted.' },
  { label: 'BPI Savings', kind: 'bank', instructions: 'InstaPay, BPI Transfer, and QR Ph accepted.' },
  { label: 'UnionBank', kind: 'bank', instructions: 'InstaPay and PESONet transfers accepted.' },
  { label: 'GoTyme Bank', kind: 'bank', instructions: 'InstaPay and QR Ph transfers accepted.' },
];

const PRESET_INSTRUCTIONS = new Set(METHOD_PRESETS.map((p) => p.instructions));

function MethodPreview({ f, qrSrc, logoSrc }: { f: typeof blankAccount; qrSrc: string | null; logoSrc: string | null }) {
  const account = { ...f, kind: f.kind as PaymentAccount['kind'], label: f.label || 'Method name', account_name: f.account_name || 'Account name', account_number: f.account_number || '—' };
  return (
    <section className="lg:sticky lg:top-0 lg:self-start" aria-label="Checkout preview">
      <div className="overflow-hidden rounded-xl border border-line bg-surface-2/40">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <span aria-hidden className={cn('size-2 rounded-full', f.enabled ? 'bg-long' : 'bg-muted/60')} />
            Buyer checkout preview
          </div>
          <Badge tone={f.enabled ? 'long' : 'neutral'}>{f.enabled ? 'Live on checkout' : 'Hidden draft'}</Badge>
        </div>
        <div className="space-y-3 bg-[radial-gradient(var(--line)_1px,transparent_1px)] [background-size:16px_16px] p-3.5 sm:p-4">
          <div className="flex items-center gap-3 rounded-xl border-2 border-accent bg-surface p-3 shadow-xs">
            <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-accent">
              <span className="size-2 rounded-full bg-accent" />
            </span>
            <MethodLogo account={account} src={logoSrc} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{account.label}</p>
              <p className="truncate text-xs text-muted">{methodSubtitle({ kind: account.kind, qr_path: qrSrc })}</p>
            </div>
            {qrSrc && <Badge tone="accent" className="shrink-0">QR</Badge>}
          </div>
          <TransferDetails account={account} amountMinor={49900} code="DN-PREVIEW" qrSrc={qrSrc} logoSrc={logoSrc} />
          <p className="px-0.5 text-xs text-muted">
            Sample amount and reference. {f.enabled ? 'Buyers will see this option right after you save.' : 'Toggle “Show to buyers” below when ready to publish.'}
          </p>
        </div>
      </div>
    </section>
  );
}

function AccountsManager() {
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const formId = useId();
  const accounts = useQuery({
    queryKey: ['admin-payment-accounts', page, size],
    queryFn: async () => {
      return readPage<PaymentAccount>(await db().from('payment_accounts').select('*', { count: 'exact' }).order('sort_order').order('label').order('id')
        .range(page * size, (page + 1) * size));
    },
  });
  const [f, setF] = useState(blankAccount);
  const [editing, setEditing] = useState(false);
  const [initial, setInitial] = useState(blankAccount);
  const [qr, setQr] = useState<File | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const qrLocal = useObjectUrl(qr);
  const logoLocal = useObjectUrl(logo);
  const dismiss = () => { setEditing(false); setF(blankAccount); setQr(null); setLogo(null); };

  const save = useMutation({
    mutationFn: async () => {
      const qr_path = qr ? await uploadImage(qr, 'payment-qr', 'QR image') : f.qr_path;
      const uploaded = qr && qr_path ? [{ bucket: 'public-assets', path: qr_path }] : [];
      let logo_path = f.logo_path;
      if (logo) {
        try {
          logo_path = await uploadImage(logo, 'payment-logos', 'logo');
          uploaded.push({ bucket: 'public-assets', path: logo_path });
        } catch (error) {
          throw new Error(await failedUploadMessage(friendlyError(error), uploaded));
        }
      }
      const row = {
        kind: f.kind, label: f.label.trim(), account_name: f.account_name.trim(), account_number: f.account_number.trim(),
        instructions: f.instructions.trim(), sort_order: Number(f.sort_order) || 0, enabled: f.enabled, qr_path, logo_path,
      };
      const write = f.id ? db().from('payment_accounts').update(row).eq('id', f.id) : db().from('payment_accounts').insert(row);
      const { error } = await write.select('id').single();
      if (error) throw new Error(await failedUploadMessage(friendlyError(error), uploaded, error.code));
    },
    onSuccess: () => {
      const text = f.id ? 'Payment method updated. Orders already paid keep the details they were paid with.' : 'Payment method added.';
      setMsg({ kind: 'success', text });
      toast.success(f.id ? 'Payment method updated' : 'Payment method added');
      dismiss();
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
  const dirty = Boolean(qr || logo || JSON.stringify(f) !== JSON.stringify(initial));

  return (
    <div className="space-y-6">
      {msg && !editing && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <Section title="Payment methods" actions={<Button size="sm" onClick={() => { setInitial(blankAccount); setMsg(null); setEditing(true); }}><Plus aria-hidden className="size-4" />Add method</Button>}>
        {accounts.isPending ? <LoadingBlock /> : accounts.isError ? <ErrorNotice error={accounts.error} onRetry={() => void accounts.refetch()} /> : accounts.data.length === 0 ? (
          <EmptyState title="No payment methods yet">Add the bank or e-wallet account members should pay into. Buyers cannot pay until one is shown.</EmptyState>
        ) : (
          <Table caption="Payment methods" head={['Method', 'Number', 'QR', 'Status', '']}>
            {accounts.data.slice(0, size).map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <MethodLogo account={a} size="sm" />
                    <div><span className="font-medium">{a.label}</span><span className="block text-xs text-muted">{a.account_name} · {a.kind === 'bank' ? 'Bank' : 'E-wallet'}</span></div>
                  </div>
                </td>
                <td className="px-3 py-2.5 font-mono text-sm">{a.account_number}</td>
                <td className="px-3 py-2.5">{a.qr_path ? <img src={qrUrl(a.qr_path)!} alt={`QR code for ${a.label}`} width={40} height={40} loading="lazy" className="size-10 rounded border border-line bg-white object-contain" /> : <span className="text-xs text-muted">None</span>}</td>
                <td className="px-3 py-2.5"><Button size="sm" variant={a.enabled ? 'secondary' : 'ghost'} aria-pressed={a.enabled} onClick={() => toggle(a)}>{a.enabled ? 'Shown to buyers' : 'Hidden'}</Button></td>
                <td className="px-3 py-2.5 text-right">
                  <Button size="sm" variant="ghost" aria-label={`Edit ${a.label}`} onClick={() => {
                    const values = { id: a.id, kind: a.kind, label: a.label, account_name: a.account_name, account_number: a.account_number, instructions: a.instructions, sort_order: String(a.sort_order), enabled: a.enabled, qr_path: a.qr_path, logo_path: a.logo_path ?? null };
                    setF(values); setInitial(values); setMsg(null); setEditing(true);
                  }}>Edit</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        {accounts.data && <ListPages page={page} hasNext={accounts.data.length > size} total={accounts.data.total} size={size} noun="methods" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
        <p className="mt-4 text-xs text-muted">Methods are never deleted, and replaced QR codes and logos are kept, so every past order still shows the exact details the buyer paid to. Hide a method to stop offering it.</p>
      </Section>

      {editing && <EditorDialog title={f.id ? 'Edit payment method' : 'Add payment method'} onDismiss={dismiss} busy={save.isPending} wide
        dirty={dirty} footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <label className={cn(
              'inline-flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-1.5 text-sm transition-colors select-none pointer-coarse:min-h-11',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40',
              f.enabled ? 'border-long/40 bg-long-soft/60 text-long' : 'border-line bg-surface-2/50 text-muted hover:text-ink',
            )}>
              <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} className="sr-only" />
              <span aria-hidden className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors', f.enabled ? 'bg-long' : 'bg-line')}>
                <span className={cn('inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform', f.enabled ? 'translate-x-[18px]' : 'translate-x-[3px]')} />
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                {f.enabled ? <Eye aria-hidden className="size-3.5" /> : <EyeOff aria-hidden className="size-3.5" />}
                Show to buyers
              </span>
            </label>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="ghost" disabled={save.isPending} onClick={async () => {
                if (!dirty || await confirm({
                  title: 'Discard unsaved changes?',
                  description: 'You have unsaved changes to this payment method. Closing now will discard them.',
                  confirmLabel: 'Discard changes',
                  cancelLabel: 'Keep editing',
                  tone: 'warn',
                })) dismiss();
              }}>Cancel</Button>
              <Button form={formId} type="submit" loading={save.isPending}>
                {f.id ? <Check aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
                {f.id ? 'Save method' : 'Add method'}
              </Button>
            </div>
          </div>
        }>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-start">
          <form id={formId} className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
            {!f.id && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
                  <Sparkles aria-hidden className="size-3.5 text-accent-text" /> Quick presets (optional)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {METHOD_PRESETS.map((preset) => {
                    const active = f.label === preset.label && f.kind === preset.kind;
                    const PresetIcon = preset.kind === 'bank' ? Landmark : Smartphone;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setF((curr) => ({
                          ...curr,
                          kind: preset.kind,
                          label: preset.label,
                          instructions: !curr.instructions || PRESET_INSTRUCTIONS.has(curr.instructions) ? preset.instructions : curr.instructions,
                        }))}
                        className={cn(
                          'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors pointer-coarse:min-h-10',
                          active ? 'border-accent bg-accent-soft text-accent-text' : 'border-line bg-surface-2/40 text-muted hover:border-muted/50 hover:text-ink',
                        )}
                      >
                        <PresetIcon aria-hidden className="size-3" />
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7.5rem] sm:items-start">
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium text-ink">Type</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'bank', label: 'Bank', sub: 'Account number', Icon: Landmark },
                    { value: 'ewallet', label: 'E-wallet', sub: 'Mobile number', Icon: Smartphone },
                  ] as const).map(({ value, label, sub, Icon }) => {
                    const selected = f.kind === value;
                    return (
                      <label
                        key={value}
                        className={cn(
                          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors',
                          'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40',
                          selected ? 'border-accent bg-accent-soft/45 text-ink' : 'border-line bg-surface-2/30 text-muted hover:border-muted/50 hover:text-ink',
                        )}
                      >
                        <input type="radio" name="account-kind" value={value} checked={selected} onChange={() => setF({ ...f, kind: value })} className="sr-only" />
                        <span aria-hidden className={cn('flex size-8 shrink-0 items-center justify-center rounded-md', selected ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-muted')}>
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 leading-tight">
                          <span className="block text-sm font-medium text-ink">{label}</span>
                          <span className="block truncate text-[11px] text-muted">{sub}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <TextField label="Order" type="number" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} hint="Lower first." />
            </div>

            <TextField label="Name shown to buyers" value={f.label} required minLength={2} maxLength={60} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="e.g. BDO Savings, GCash" />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Account name" value={f.account_name} required minLength={2} maxLength={100} onChange={(e) => setF({ ...f, account_name: e.target.value })} placeholder="e.g. Juan Dela Cruz" />
              <TextField label={f.kind === 'bank' ? 'Account number' : 'Mobile number'} value={f.account_number} required minLength={4} maxLength={40} onChange={(e) => setF({ ...f, account_number: e.target.value })} placeholder={f.kind === 'bank' ? '0012 3456 7890' : '0917 123 4567'} />
            </div>
            <TextArea label="Instructions" value={f.instructions} maxLength={500} rows={2} onChange={(e) => setF({ ...f, instructions: e.target.value })} hint="Optional. e.g. InstaPay and PESONet accepted." />

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <ImageUploadCard
                label="Logo"
                icon={ImagePlus}
                emptyActionLabel="Upload logo"
                accept={IMAGE_TYPES.join(',')}
                previewSrc={logoSrc}
                file={logo}
                onFile={setLogo}
                onRemove={() => setF({ ...f, logo_path: null })}
                hint="Square PNG, JPG or WebP, max 2 MB."
              />
              <ImageUploadCard
                label="QR code"
                icon={QrCode}
                emptyActionLabel="Upload QR"
                accept={IMAGE_TYPES.join(',')}
                previewSrc={qrSrc}
                file={qr}
                onFile={setQr}
                onRemove={() => setF({ ...f, qr_path: null })}
                hint="Static QR from your bank or e-wallet, max 2 MB."
              />
            </div>
            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
          </form>
          <MethodPreview f={f} qrSrc={qrSrc} logoSrc={logoSrc} />
        </div>
      </EditorDialog>}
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
  const [params, setParams] = useSearchParams();
  const settings = params.get('view') === 'settings';
  return (
    <>
      <PageHeader eyebrow="Commerce" title="Payments">
        Review transfers and manage the payment methods members see at checkout.
      </PageHeader>
      <nav aria-label="Payments workspace" className="mb-5 flex flex-wrap gap-2">
        <Button size="sm" variant={settings ? 'ghost' : 'secondary'} aria-current={!settings ? 'page' : undefined} onClick={() => setParams({})}>Payment review</Button>
        <Button size="sm" variant={settings ? 'secondary' : 'ghost'} aria-current={settings ? 'page' : undefined} onClick={() => setParams({ view: 'settings' })}>Payment setup</Button>
      </nav>
      {settings ? <div className="space-y-6">
        <AccountsManager />
        <div className="grid gap-6 xl:grid-cols-2">
          <CheckoutSettings />
          <ConfigHistory />
        </div>
      </div> : <ReviewQueue />}
    </>
  );
}

// ------------------------------------------------------------------ plans

interface SaleRow { scope_product_id: string; discount_value: number; starts_at: string | null; ends_at: string }
const SALE_COLUMNS = 'scope_product_id,discount_value,starts_at,ends_at';
type PlanWithSale = Plan & { sale: SaleRow | null };
/** A timestamp as a date-and-time input shows it, always in Philippine time, and back. */
const toInput = (iso: string | null | undefined) => { if (!iso) return ''; const { date, time } = isoToManila(iso); return `${date}T${time}`; };
const fromInput = (value: string) => manilaToIso(value.slice(0, 10), value.slice(11, 16));
const SALE_ERRORS: Record<string, string> = {
  sale_price_invalid: 'The sale price must be lower than the normal price and at least the smallest amount checkout accepts.',
  sale_time_invalid: 'The sale must end in the future, after it starts.',
};
const saleError = (error: { message: string }) => new Error(Object.entries(SALE_ERRORS).find(([code]) => error.message.includes(code))?.[1] ?? friendlyError(error));

function PlanEditor({ plan, onSaved, onCancel, onCourses }: { plan?: PlanWithSale; onSaved: () => void; onCancel: () => void; onCourses: () => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  const initial = {
    name: plan?.name ?? '', description: plan?.description ?? '', price: plan ? (plan.price_minor / 100).toFixed(2) : '',
    days: String(plan?.duration_days ?? 30), slug: null as string | null,
    feed: plan?.includes_trade_feed ?? false, community: plan?.includes_community ?? false, enabled: plan?.enabled ?? false,
    onSale: Boolean(plan?.sale), salePrice: plan?.sale ? ((plan.price_minor - plan.sale.discount_value) / 100).toFixed(2) : '',
    saleStarts: toInput(plan?.sale?.starts_at), saleEnds: toInput(plan?.sale?.ends_at),
  };
  const [f, setF] = useState(initial);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  async function leave(next: () => void) {
    if (!dirty || await confirm({
      title: 'Discard unsaved changes?',
      description: 'You have unsaved changes to this membership plan. Leaving now will discard them.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      tone: 'warn',
    })) next();
  }
  const slug = f.slug ?? f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-|-$/g, '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const save = useMutation({
    onMutate: () => setErrorMessage(null),
    mutationFn: async () => {
      const price_minor = parsePesoToMinor(f.price);
      const days = Number(f.days);
      const name = f.name.trim();
      if (name.length < 2 || name.length > 80) throw new Error('Enter a plan name between 2 and 80 characters.');
      if (price_minor === null || price_minor > 2_147_483_647) throw new Error('Enter a price from ₱0 to ₱21,474,836.47 with up to two decimal places.');
      if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error('Duration must be a whole number of days from 1 to 366.');
      if (!plan) {
        const slugError = validateSlug(slug);
        if (slugError) throw new Error(slugError);
      }
      const sale = f.onSale ? { price: parsePesoToMinor(f.salePrice), starts: f.saleStarts ? fromInput(f.saleStarts) : null, ends: fromInput(f.saleEnds) } : null;
      if (sale && (sale.price === null || sale.price >= price_minor)) throw new Error(SALE_ERRORS.sale_price_invalid);
      if (sale && (!sale.ends || new Date(sale.ends).getTime() <= Math.max(Date.now(), sale.starts ? new Date(sale.starts).getTime() : 0))) throw new Error(SALE_ERRORS.sale_time_invalid);
      const values = {
        name, description: f.description.trim(), price_minor, duration_days: days,
        includes_trade_feed: f.feed, includes_community: f.community, enabled: f.enabled,
      };
      const write = plan ? db().from('plans').update(values).eq('id', plan.id) : db().from('plans').insert({ ...values, slug });
      const { error } = await write.select('id').single();
      if (error?.code === '23505') throw new Error('That plan identifier is already in use. Enter a different one.');
      if (error) throw new Error(friendlyError(new Error(error.message)));
      if (!plan) return;
      // Saved again even when only the normal price changed: the sale price stays what the owner typed.
      const change = sale ? await db().rpc('admin_set_plan_sale', { p_plan_id: plan.id, p_sale_price_minor: sale.price, p_starts_at: sale.starts, p_ends_at: sale.ends })
        : plan.sale ? await db().rpc('admin_end_plan_sale', { p_plan_id: plan.id }) : null;
      if (change?.error) throw new Error(`The plan is saved, but the sale is not. ${saleError(change.error).message}`);
    },
    onSuccess: () => { toast.success(plan ? 'Membership plan saved' : 'Membership plan created'); onSaved(); },
    onError: (e) => setErrorMessage(e.message),
  });
  const endSale = useMutation({
    mutationFn: async () => {
      if (!await confirm({ title: 'End this sale now?', description: 'Buyers see the normal price again. Orders already started keep the sale price.', confirmLabel: 'End sale', cancelLabel: 'Keep it', tone: 'warn' })) return false;
      const { error } = await db().rpc('admin_end_plan_sale', { p_plan_id: plan!.id });
      if (error) throw saleError(error);
      return true;
    },
    onSuccess: (ended) => { if (ended) { toast.success('Sale ended'); onSaved(); } },
    onError: (e) => setErrorMessage(e.message),
  });
  return (
    <EditorDialog title={plan ? `Edit ${plan.name}` : 'New membership plan'} onDismiss={onCancel} busy={save.isPending} dirty={dirty}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!save.isPending) save.mutate(); }}>
        <TextField autoFocus={!plan} label="Plan name" value={f.name} required minLength={2} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Price (PHP)" value={f.price} inputMode="decimal" required onChange={(e) => setF({ ...f, price: e.target.value })} />
          <TextField label="Duration (days)" type="number" min={1} max={366} value={f.days} required onChange={(e) => setF({ ...f, days: e.target.value })} />
        </div>
        {!plan && <TextField label="Plan identifier" value={slug} required maxLength={80} hint="Lowercase letters, numbers and hyphens. Generated from the name unless you edit it." onChange={(e) => setF({ ...f, slug: e.target.value })} />}
        <TextArea label="Description" className="sm:col-span-2" value={f.description} maxLength={2000} rows={3} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <div className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2">
          {/* Journal and community are switched off (owner, 2026-12-19): their plan flags are kept as they are, not offered. */}
          <Checkbox label="Available to buy" hint={plan ? undefined : 'Enable when you want members to be able to buy this plan.'} checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
        </div>
        {plan && (
          <fieldset className="grid gap-4 border-t border-line pt-4 sm:col-span-2 sm:grid-cols-3">
            <legend className="sr-only">Sale</legend>
            <div className="sm:col-span-3"><Checkbox label="Sale price" hint="Buyers see the normal price crossed out and when the sale ends. Then the normal price comes back by itself." checked={f.onSale} onChange={(e) => setF({ ...f, onSale: e.target.checked })} /></div>
            {f.onSale && (
              <>
                <TextField label="Sale price (PHP)" value={f.salePrice} inputMode="decimal" required onChange={(e) => setF({ ...f, salePrice: e.target.value })} />
                <TextField label="Starts" type="datetime-local" value={f.saleStarts} hint="Empty means now." onChange={(e) => setF({ ...f, saleStarts: e.target.value })} />
                <TextField label="Ends" type="datetime-local" value={f.saleEnds} required hint="Philippine time." onChange={(e) => setF({ ...f, saleEnds: e.target.value })} />
                <p className="text-sm text-muted sm:col-span-3">Each person gets the sale price once. An order started before the end keeps its sale price until the order expires.</p>
              </>
            )}
            {plan.sale && <div className="sm:col-span-3"><Button type="button" size="sm" variant="danger" loading={endSale.isPending} disabled={save.isPending} onClick={() => endSale.mutate()}>End sale now</Button></div>}
          </fieldset>
        )}
        {errorMessage && <Notice kind="error" className="sm:col-span-2">{errorMessage}</Notice>}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" loading={save.isPending}>{plan ? 'Save plan' : 'Create plan'}</Button>
          {plan && <Button type="button" variant="secondary" onClick={() => leave(onCourses)} disabled={save.isPending}>Manage included courses</Button>}
          <Button type="button" variant="ghost" onClick={() => leave(onCancel)} disabled={save.isPending}>Cancel</Button>
        </div>
      </form>
    </EditorDialog>
  );
}

export function AdminPlansPage() {
  const qc = useQueryClient();
  const [editor, setEditor] = useState<PlanWithSale | 'new' | null>(null);
  const [coursePlan, setCoursePlan] = useState<PlanWithSale | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const plans = useQuery({
    queryKey: ['admin-plans', page, size],
    queryFn: async () => {
      const [rows, sales] = await Promise.all([
        db().from('plans').select('id,name,price_minor,duration_days,enabled', { count: 'exact' }).order('price_minor').order('id').range(page * size, (page + 1) * size),
        db().from('promotions').select(SALE_COLUMNS).eq('is_plan_sale', true).eq('enabled', true).gt('ends_at', new Date().toISOString()),
      ]);
      if (sales.error) throw sales.error;
      const byPlan = new Map((sales.data as SaleRow[]).map((sale) => [sale.scope_product_id, sale]));
      const plans = readPage<Pick<Plan, 'id' | 'name' | 'price_minor' | 'duration_days' | 'enabled'>>(rows);
      return { rows: plans.slice(0, size).map((plan) => ({ ...plan, sale: byPlan.get(plan.id) ?? null })), hasNext: plans.length > size, total: plans.total };
    },
  });
  const edit = useMutation({
    mutationFn: async (id: string) => {
      const [{ data, error }, sale] = await Promise.all([
        db().from('plans').select('*').eq('id', id).single(),
        db().from('promotions').select(SALE_COLUMNS).eq('is_plan_sale', true).eq('enabled', true).eq('scope_product_id', id).gt('ends_at', new Date().toISOString()).limit(1),
      ]);
      const failed = error ?? sale.error;
      if (failed) throw new Error(friendlyError(failed));
      return { ...(data as Plan), sale: (sale.data as SaleRow[])[0] ?? null };
    },
    onSuccess: (plan) => { setNotice(null); setEditor(plan); },
  });
  const refreshPlans = () => {
    void qc.invalidateQueries({ queryKey: ['admin-plans'] });
    void qc.invalidateQueries({ queryKey: ['plans'] });
  };
  const createButton = <Button size="sm" disabled={edit.isPending} onClick={() => { edit.reset(); setNotice(null); setEditor('new'); }}><Plus aria-hidden className="size-4" />Create plan</Button>;
  return (
    <>
      <PageHeader eyebrow="Commerce" title="Membership plans" actions={Boolean(plans.data?.rows.length) && createButton}>
        Manage pricing, sales, duration and benefits. Renewals add days to a member’s current term. Discount codes are under Promotions.
      </PageHeader>
      <div className="space-y-4">
        {notice && <Notice kind="success">{notice}</Notice>}
        {edit.isError && <ErrorNotice error={edit.error} />}
        {editor && <PlanEditor plan={editor === 'new' ? undefined : editor} onCancel={() => setEditor(null)}
          onCourses={() => { if (editor !== 'new') { setCoursePlan(editor); setEditor(null); } }}
          onSaved={() => {
          setNotice(editor === 'new' ? 'Membership plan created. Use Edit to add included courses.' : 'Plan saved. New prices apply to new orders only.');
          setEditor(null);
          refreshPlans();
        }} />}
        {coursePlan && <PlanCoursesDialog plan={coursePlan} onDismiss={() => { setEditor(coursePlan); setCoursePlan(null); }}
          onSaved={() => { setCoursePlan(null); setNotice('Included courses saved.'); }} />}
        {plans.isPending ? <LoadingBlock /> : plans.isError ? <ErrorNotice error={plans.error} onRetry={() => void plans.refetch()} /> : plans.data.rows.length === 0 && page === 0 ? (
          <EmptyState icon={<CalendarClock />} title="No membership plans yet" action={createButton}>Create a plan to set what members can buy and what their membership includes.</EmptyState>
        ) : (
          <Section title="Plans">
            <Table caption="Membership plans" head={['Plan', 'Price', '']}>
              {plans.data.rows.map((plan) => (
                <tr key={plan.id}>
                  <td className="px-3 py-3"><span className="block font-semibold wrap-anywhere">{plan.name}</span><Badge className="mt-1" tone={plan.enabled ? 'long' : 'neutral'}>{plan.enabled ? 'Available' : 'Hidden'}</Badge></td>
                  <td className="px-3 py-3 tabular-nums">
                    {plan.sale ? <><s className="text-muted"><span className="sr-only">Normal price </span>{formatMinor(plan.price_minor)}</s> <span className="font-semibold">{formatMinor(plan.price_minor - plan.sale.discount_value)}</span></> : formatMinor(plan.price_minor)}
                    <span className="block text-xs text-muted">{plan.duration_days} {plan.duration_days === 1 ? 'day' : 'days'}</span>
                    {plan.sale && <span className="block text-xs text-muted">{new Date(plan.sale.starts_at ?? 0).getTime() > Date.now() ? `Sale starts ${formatDateTime(plan.sale.starts_at!)}` : `Sale ends ${formatDateTime(plan.sale.ends_at)}`}</span>}
                  </td>
                  <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Edit ${plan.name}`} disabled={edit.isPending} loading={edit.isPending && edit.variables === plan.id} onClick={() => edit.mutate(plan.id)}>Edit</Button></td>
                </tr>
              ))}
            </Table>
            <ListPages page={page} hasNext={plans.data.hasNext} total={plans.data.total} size={size} noun="plans" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />
          </Section>
        )}
      </div>
    </>
  );
}
