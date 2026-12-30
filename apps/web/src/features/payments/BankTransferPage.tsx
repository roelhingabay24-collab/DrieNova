import { formatDateTime, formatMinor } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, CalendarClock, Check, ChevronRight, Clock, Crown, Info, Presentation, UploadCloud, Zap } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { TextArea, TextField } from '@/components/ui/field';
import { EmptyState, ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { db } from '@/lib/supabase';
import { MethodLogo, methodSubtitle, TransferDetails, type AccountSnapshot, type PaymentAccount } from './parts';
import { planReceipt, prepareReceipt, RECEIPT_TYPES } from './prepareReceipt';
import { paymentCode, paymentError } from './provider';

export { qrUrl, type PaymentAccount } from './parts';

type ProductKind = 'course' | 'plan' | 'mentorship';

const KIND = {
  course: { noun: 'course', unlocked: 'Course unlocked', icon: BookOpen, back: '/membership', backLabel: 'Checkout' },
  plan: { noun: 'membership', unlocked: 'Membership activation', icon: Crown, back: '/membership', backLabel: 'Checkout' },
  mentorship: { noun: 'mentorship', unlocked: 'Seat confirmed', icon: Presentation, back: '/mentorship', backLabel: 'Mentorship' },
} as const;

interface OrderRow {
  id: string; status: string; provider: string; total_minor: number; currency: string; expires_at: string; created_at: string;
  order_items: { title_snapshot: string; product_kind: ProductKind; duration_days: number | null }[];
}

interface Submission {
  id: string; status: 'submitted' | 'approved' | 'rejected'; reference_number: string; amount_minor: number;
  paid_on: string; review_note: string | null; created_at: string; account_snapshot: AccountSnapshot | null;
}

interface Guidance { order_ttl_hours: number; review_eta: string; checkout_note: string }

const TYPES = RECEIPT_TYPES;
const todayInManila = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

async function sha256(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ status model

type Phase = 'awaiting' | 'submitted' | 'rejected' | 'paid' | 'closed';

function phaseOf(order: OrderRow, latest?: Submission): Phase {
  if (order.status === 'paid') return 'paid';
  if (order.status !== 'pending') return 'closed';
  if (latest?.status === 'submitted') return 'submitted';
  if (latest?.status === 'rejected') return 'rejected';
  return 'awaiting';
}

const STATUS: Record<Phase, { label: string; className: string }> = {
  awaiting: { label: 'Awaiting payment', className: 'bg-surface-2 text-ink' },
  submitted: { label: 'Pending verification', className: 'bg-accent-soft text-accent-text' },
  rejected: { label: 'Not verified', className: 'bg-short-soft text-short' },
  paid: { label: 'Verified', className: 'bg-long-soft text-long' },
  closed: { label: 'Closed', className: 'bg-surface-2 text-muted' },
};

const STEPS = ['Method', 'Transfer', 'Proof', 'Verification'];

function Stepper({ current, complete }: { current: number; complete: boolean }) {
  // Share of steps finished, for the bar under the steps (state indication; transform only).
  const progress = complete ? 1 : (current - 1) / STEPS.length;
  return (
    <div>
      <ol aria-label="Payment steps" className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
        {STEPS.map((s, i) => {
          const n = i + 1;
          const done = complete || n < current;
          const active = !complete && n === current;
          return (
            <li key={s} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
              <span className={cn('flex size-7 items-center justify-center rounded-full border text-xs font-semibold tabular transition-colors duration-200',
                active ? 'border-accent bg-accent text-white' : done ? 'border-accent/40 bg-accent-soft text-accent-text' : 'border-line text-muted')}>
                {done ? <Check aria-hidden className="size-3.5" /> : n}<span className="sr-only">{done ? ` ${n} (done)` : active ? ' (current)' : ''}</span>
              </span>
              <span className={cn(active ? 'font-semibold text-ink' : 'text-muted max-sm:sr-only')}>{s}</span>
              {n < STEPS.length && <span aria-hidden className={cn('mx-0.5 h-px w-4 transition-colors duration-200 sm:mx-1 sm:w-8', done ? 'bg-accent' : 'bg-line')} />}
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-3 h-1 max-w-md overflow-hidden rounded-full bg-surface-2">
        <div className="h-full origin-left rounded-full bg-accent transition-[scale] duration-(--dur-slow) ease-(--ease-out) motion-reduce:transition-none" style={{ scale: `${progress} 1` }} />
      </div>
    </div>
  );
}

function Timeline({ phase, unlocked }: { phase: Phase; unlocked: string }) {
  const items = [
    { title: 'Payment submitted', detail: 'Waiting for admin review', done: phase === 'submitted' || phase === 'paid' },
    { title: 'Under verification', detail: 'Matched against our account statement', done: phase === 'paid', current: phase === 'submitted' },
    { title: unlocked, detail: 'Starts right after verification', done: phase === 'paid' },
  ];
  return (
    <ol className="space-y-0 rounded-lg border border-line bg-surface-2/40 p-4">
      {items.map((it, i) => (
        <li key={it.title} className="relative flex gap-3 pb-4 last:pb-0">
          {i < items.length - 1 && <span aria-hidden className="absolute left-[7px] top-5 h-[calc(100%-12px)] w-px bg-line" />}
          <span aria-hidden className={cn('mt-0.5 size-[15px] shrink-0 rounded-full border-2',
            it.done ? 'border-accent bg-accent' : it.current ? 'border-accent bg-surface' : 'border-line bg-surface')} />
          <span className="text-sm">
            <span className={cn('block', it.done || it.current ? 'font-medium text-ink' : 'text-muted')}>
              {it.title}<span className="sr-only">{it.done ? ': done' : it.current ? ': in progress' : ': not yet'}</span>
            </span>
            {(it.done || it.current) && <span className="block text-xs text-muted">{it.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

// ------------------------------------------------------------------ page

export function BankTransferPage() {
  const { orderId = '' } = useParams();
  const { userId } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ['bank-transfer', orderId];

  const data = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [order, subs, accounts, guidance] = await Promise.all([
        db().from('orders').select('id, status, provider, total_minor, currency, expires_at, created_at, order_items(title_snapshot, product_kind, duration_days)').eq('id', orderId).maybeSingle(),
        db().from('payment_submissions').select('id, status, reference_number, amount_minor, paid_on, review_note, created_at, account_snapshot').eq('order_id', orderId).order('created_at', { ascending: false }),
        db().from('payment_accounts').select('*').eq('enabled', true).order('sort_order'),
        db().rpc('payment_guidance'),
      ]);
      if (order.error) throw order.error;
      if (subs.error) throw subs.error;
      if (accounts.error) throw accounts.error;
      return {
        order: order.data as unknown as OrderRow | null,
        submissions: (subs.data ?? []) as unknown as Submission[],
        accounts: (accounts.data ?? []) as PaymentAccount[],
        guidance: (guidance.data ?? null) as Guidance | null,
      };
    },
  });

  const [accountId, setAccountId] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(todayInManila);
  const [remarks, setRemarks] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const submit = useMutation({
    mutationFn: async (account: string) => {
      const order = data.data!.order!;
      // The fingerprint is taken from the original file, so the same receipt is caught even if it was shrunk differently.
      const hash = await sha256(file!);
      const upload = await prepareReceipt(file!);
      const ext = upload.type === 'application/pdf' ? 'pdf' : upload.type.split('/')[1]!.replace('jpeg', 'jpg');
      const path = `${userId}/${order.id}/${crypto.randomUUID()}.${ext}`;
      const up = await db().storage.from('payment-receipts').upload(path, upload, { contentType: upload.type, upsert: false });
      if (up.error) throw new Error(up.error.message);
      const { error } = await db().rpc('submit_payment_proof', {
        p_order_id: order.id, p_account_id: account, p_reference: reference.trim(), p_amount_minor: order.total_minor,
        p_paid_on: paidOn, p_receipt_path: path, p_receipt_sha256: hash, p_remarks: remarks.trim() || null,
      });
      if (error) throw new Error(paymentError(error.message));
    },
    onSuccess: () => {
      setReference(''); setRemarks(''); setFile(null);
      toast.success('Proof of payment submitted', 'We will notify you once verified.');
      void qc.invalidateQueries({ queryKey: key });
      for (const name of ['mentorship', 'member-purchase-status', 'plan-orders', 'admin-payments', 'admin-overview']) {
        void qc.invalidateQueries({ queryKey: [name] });
      }
    },
  });

  if (data.isError) return <ErrorNotice error={data.error} onRetry={() => data.refetch()} />;
  if (data.isPending) return <LoadingBlock label="Loading your order" />;
  const { order, submissions, accounts, guidance } = data.data;
  if (!order) return <EmptyState title="Order not found" action={<ButtonLink to="/account" variant="secondary">Go to your account</ButtonLink>}>It may belong to another account.</EmptyState>;

  const item = order.order_items[0];
  const kind = item?.product_kind ?? 'course';
  const isPlan = kind === 'plan';
  const info = KIND[kind];
  const code = paymentCode(order.id);
  const latest = submissions[0];
  const phase = phaseOf(order, latest);
  const open = phase === 'awaiting' || phase === 'rejected';
  const chosenId = accountId ?? accounts[0]?.id ?? null;
  const chosen = accounts.find((a) => a.id === chosenId) ?? null;
  const reviewEta = guidance?.review_eta ?? 'Within 1 business day';
  const step = phase === 'submitted' ? 4 : (file || reference.trim().length > 0) ? 3 : chosen ? 2 : 1;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next = {
      account: chosen ? null : 'Choose the account you paid to.',
      reference: reference.trim().length >= 4 ? null : 'Enter the reference number from your bank or e-wallet receipt.',
      paidOn: paidOn ? null : 'Enter the date you paid.',
      file: !file ? 'Attach a screenshot or PDF of the receipt.' : (() => { const plan = planReceipt(file); return plan.ok ? null : plan.error; })(),
      remarks: remarks.trim().length > 500 ? 'Keep remarks to 500 characters.' : null,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean) || !chosen) {
      const formEl = e.currentTarget;
      requestAnimationFrame(() => {
        formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    submit.mutate(chosen.id);
  }

  const summary = (
    <aside aria-label="Order summary" className="lg:sticky lg:top-20 lg:self-start">
      <div className="rounded-xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
            <info.icon className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted">Order <span className="font-mono">{code}</span></p>
            <p className="font-semibold leading-snug">{item?.title_snapshot}</p>
            {isPlan && item?.duration_days && <p className="text-sm text-muted">{item.duration_days} days of membership</p>}
          </div>
        </div>
        <p className="mt-5 text-sm text-muted">Amount to pay</p>
        <p className="font-mono text-3xl font-bold tabular">{formatMinor(order.total_minor)}</p>
        <dl className="mt-4 space-y-2.5 border-t border-line pt-4 text-sm">
          {order.status === 'pending' && (
            <div className="flex gap-2"><dt className="flex w-36 shrink-0 items-center gap-2 text-muted"><CalendarClock aria-hidden className="size-4" /> Payment deadline</dt><dd className="font-medium">{formatDateTime(order.expires_at)}</dd></div>
          )}
          <div className="flex gap-2"><dt className="flex w-36 shrink-0 items-center gap-2 text-muted"><Zap aria-hidden className="size-4" /> Estimated approval</dt><dd className="font-medium">{reviewEta}</dd></div>
          <div className="flex gap-2"><dt className="flex w-36 shrink-0 items-center gap-2 text-muted"><Info aria-hidden className="size-4" /> Access starts</dt><dd className="font-medium">After payment verification</dd></div>
        </dl>
        <div className="mt-5 border-t border-line pt-4">
          <h2 className="text-sm font-semibold">Payment status</h2>
          <p role="status" className={cn('my-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold', STATUS[phase].className)}>
            <Clock aria-hidden className="size-4" /> {STATUS[phase].label}
          </p>
          <Timeline phase={phase} unlocked={info.unlocked} />
        </div>
      </div>
      <p className="mt-3 px-1 text-xs leading-relaxed text-muted">Receipts are stored privately and only staff can view them. Pay only to the accounts shown on this page.</p>
    </aside>
  );

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center pt-5 gap-1.5 text-sm text-muted">
        <Link to={info.back} className="hover:text-ink">{info.backLabel}</Link><ChevronRight aria-hidden className="size-3.5" /><span aria-current="page" className="font-medium text-ink">Pay by bank transfer</span>
      </nav>
      <div className="grid gap-8 pb-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-7">
          <header className="space-y-3">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Pay by bank transfer</h1>
            <p className="text-muted">Complete your {info.noun} payment and submit your proof for verification.</p>
            <Stepper current={step} complete={phase === 'paid'} />
          </header>

          {phase === 'paid' && (
            <Notice kind="success" title="Payment verified">
              {kind === 'mentorship' ? <>Your seat is confirmed. The meeting link opens 15 minutes before the start on your <Link to="/mentorship" className="font-medium underline">Mentorship page</Link>.</>
                : isPlan ? <>Your membership is active. <Link to="/membership" className="font-medium underline">See your membership</Link>.</>
                : <>The course is in your library. <Link to="/learn" className="font-medium underline">Start learning</Link>.</>}
            </Notice>
          )}
          {phase === 'closed' && (
            <Notice kind="warn" title="This order is closed">
              {kind === 'mentorship' ? <>It was {order.status}. See the open sessions on your <Link to="/mentorship" className="font-medium underline">Mentorship page</Link>.</> : <>It was {order.status}. Start a new purchase from the <Link to="/courses" className="font-medium underline">course</Link> or <Link to="/membership" className="font-medium underline">membership</Link> page.</>}
            </Notice>
          )}
          {phase === 'submitted' && latest && (
            <Notice kind="info" title="Proof received, pending verification">
              Reference {latest.reference_number}, sent {formatDateTime(latest.created_at)}. Access opens as soon as the transfer is matched. {reviewEta}.
            </Notice>
          )}
          {phase === 'rejected' && latest && (
            <Notice kind="error" title="Payment not verified">
              {latest.review_note ?? 'The transfer could not be matched.'} Check the details below and send the proof again.
            </Notice>
          )}

          {open && (
            <>
              <section aria-labelledby="step-method">
                <h2 id="step-method" className="text-lg font-semibold">1. Choose payment method</h2>
                {accounts.length === 0 ? (
                  <Notice kind="warn" className="mt-3">No payment methods are available yet. Please try again later.</Notice>
                ) : (
                  <fieldset className="mt-3 grid gap-3 sm:grid-cols-2">
                    <legend className="sr-only">Payment method</legend>
                    {accounts.map((a) => (
                      <label key={a.id} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent',
                        chosenId === a.id ? 'border-accent bg-accent-soft/40 ring-1 ring-accent/30' : 'border-line bg-surface hover:border-muted/60')}>
                        <input type="radio" name="method" value={a.id} checked={chosenId === a.id} onChange={() => setAccountId(a.id)} className="size-4 shrink-0 accent-[var(--accent)]" />
                        <MethodLogo account={a} />
                        <span className="min-w-0">
                          <span className="block font-semibold">{a.label}</span>
                          <span className="block text-sm text-muted">{methodSubtitle(a)}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {errors.account && <p role="alert" className="mt-2 text-sm text-short">{errors.account}</p>}
              </section>

              {chosen && (
                <section aria-labelledby="step-transfer">
                  <h2 id="step-transfer" className="text-lg font-semibold">2. {chosen.qr_path ? 'Scan QR or transfer manually' : 'Transfer manually'}</h2>
                  <div className="mt-3"><TransferDetails account={chosen} amountMinor={order.total_minor} code={code} /></div>
                </section>
              )}

              <section aria-labelledby="step-proof">
                <h2 id="step-proof" className="text-lg font-semibold">3. Submit proof of payment</h2>
                <form onSubmit={onSubmit} noValidate className="mt-3 space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField label="Transaction reference" name="reference" value={reference} onChange={(e) => setReference(e.target.value)} required
                      autoComplete="off" spellCheck={false} maxLength={64} error={errors.reference} placeholder="From your bank or e-wallet receipt" />
                    <TextField label="Date paid" type="date" name="paid_on" value={paidOn} max={todayInManila()} onChange={(e) => setPaidOn(e.target.value)} required error={errors.paidOn} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Receipt proof <span className="text-short" aria-hidden>*</span></span>
                      <label htmlFor="receipt"
                        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragging(false);
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) { setFile(dropped); setErrors((prev) => ({ ...prev, file: null })); }
                        }}
                        className={cn('relative flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed bg-surface-2/40 p-4 text-center text-sm transition-colors hover:border-accent has-[:focus-visible]:border-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40',
                          dragging ? 'border-accent bg-accent-soft/30' : errors.file ? 'border-short' : 'border-line')}>
                        <input id="receipt" type="file" accept={TYPES.join(',')} className="sr-only" required aria-invalid={Boolean(errors.file)}
                          aria-describedby={errors.file ? 'receipt-error' : undefined} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setErrors((prev) => ({ ...prev, file: null })); }} />
                        {previewUrl ? (
                          <img src={previewUrl} alt="Selected receipt preview" className="max-h-20 rounded border border-line object-contain" />
                        ) : (
                          <UploadCloud aria-hidden className="size-6 text-accent-text" />
                        )}
                        {file ? <span className="max-w-full truncate font-medium text-ink">{file.name}</span> : <span className="font-medium text-ink">Upload or drop receipt</span>}
                        <span className="text-xs text-muted">PNG, JPG, WebP or PDF, up to 1 MB. Larger screenshots are resized for you.</span>
                      </label>
                      {errors.file && <p id="receipt-error" role="alert" className="text-sm text-short">{errors.file}</p>}
                    </div>
                    <TextArea label="Remarks (optional)" name="remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} rows={4}
                      placeholder="Add a note (e.g. transfer time, sender name)" error={errors.remarks} />
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    Payments are verified by hand and are not refundable once access is given, except as the policy or the law provides. By paying, you agree to the{' '}
                    <Link to="/legal/terms" className="underline underline-offset-4 hover:text-ink">terms</Link>, the{' '}
                    <Link to="/legal/access" className="underline underline-offset-4 hover:text-ink">tutorial access agreement</Link>, the{' '}
                    <Link to="/legal/payments" className="underline underline-offset-4 hover:text-ink">payment policy</Link> and the{' '}
                    <Link to="/legal/refunds" className="underline underline-offset-4 hover:text-ink">refund and cancellation policy</Link>, and confirm you have read the{' '}
                    <Link to="/legal/risk" className="underline underline-offset-4 hover:text-ink">risk disclosure</Link>.
                  </p>
                  {submit.isError && <Notice kind="error">{(submit.error as Error).message}</Notice>}
                  <Button type="submit" size="lg" loading={submit.isPending} disabled={accounts.length === 0}>Submit proof of payment</Button>
                </form>
              </section>
            </>
          )}

          {phase !== 'paid' && phase !== 'closed' && (
            <section aria-labelledby="step-verify">
              <h2 id="step-verify" className="text-lg font-semibold">4. Wait for admin verification</h2>
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-accent-soft/60 px-4 py-3 text-sm text-accent-text">
                <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>{guidance?.checkout_note || 'We review your payment and activate your access once the transfer appears in our account.'}</span>
              </p>
            </section>
          )}

          {submissions.length > 0 && (
            <section aria-labelledby="history">
              <h2 id="history" className="text-base font-semibold">Payment history for this order</h2>
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface text-sm">
                {submissions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                    <span className="font-mono tabular">{s.reference_number}</span>
                    <span className="text-muted">{s.account_snapshot?.label}</span>
                    <span className="text-muted">{formatDateTime(s.created_at)}</span>
                    <span className={`ml-auto font-medium ${s.status === 'approved' ? 'text-long' : s.status === 'rejected' ? 'text-short' : 'text-warn'}`}>
                      {s.status === 'submitted' ? 'Under review' : s.status === 'approved' ? 'Verified' : 'Not verified'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {summary}
      </div>
    </>
  );
}
