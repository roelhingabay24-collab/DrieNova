import { formatDate, formatDateTime, formatMinor } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { Checkbox, TextArea, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import type { AccountSnapshot } from '@/features/payments/parts';
import { paymentCode, paymentError } from '@/features/payments/provider';
import { cn } from '@/lib/cn';
import { ADMIN_PAGE_SIZE, CopyButton, DetailPanel, ListPages, ListWithDetail, ReasonAction, Table, useDiscardConfirm, ViewTabs, waited } from './shared';
import { fetchNames } from './staff-names';
import { useWorkQueue } from './work-queue';

const tabs = { submitted: 'To review', approved: 'Approved', rejected: 'Rejected', pending: 'Pending orders' } as const;
type Tab = keyof typeof tabs;
type Status = Exclude<Tab, 'pending'>;
type ReviewSummary = { id: string; order_id: string; reference_number: string; amount_minor: number; created_at: string; user_id?: string; buyer?: string;
  orders?: { status: string; total_minor?: number; order_items?: { title_snapshot: string }[] } | null };
type PendingOrder = { id: string; created_at: string; total_minor: number; order_items?: { title_snapshot: string }[] };
type ReviewDetail = Omit<ReviewSummary, 'buyer' | 'orders'> & {
  status: Status; paid_on: string; user_id: string; receipt_path: string; remarks: string | null;
  reviewed_at: string | null; review_note: string | null; account_snapshot: AccountSnapshot | null;
  payment_accounts: { label: string; account_number: string } | null; buyer: string | null;
  orders: { id: string; status: string; total_minor: number; order_items: { title_snapshot: string }[] } | null;
};

/** What the open review would lose or interrupt, so choosing another payment can ask first. */
type OpenWork = { busy: boolean; dirty: boolean };

function PaymentReviewDialog({ id, work, onClose, onSaved }: { id: string; work: RefObject<OpenWork>; onClose: () => void; onSaved: (message: string) => void }) {
  const qc = useQueryClient();
  const { userId } = useAuth();
  const toast = useToast();
  const [refunding, setRefunding] = useState(false);
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const detail = useQuery({
    queryKey: ['admin-payment', userId, id],
    queryFn: async () => {
      const { data, error } = await db().from('payment_submissions')
        .select('id,order_id,status,reference_number,amount_minor,paid_on,receipt_path,review_note,reviewed_at,created_at,user_id,remarks,account_snapshot,payment_accounts(label,account_number),orders(id,status,total_minor,order_items(title_snapshot))')
        .eq('id', id).single();
      if (error) throw new Error(paymentError(error.message));
      const person = await db().from('profiles').select('display_name').eq('id', data.user_id).maybeSingle();
      return { ...data, buyer: person.data?.display_name ?? null } as unknown as ReviewDetail;
    },
  });
  const receiptPath = detail.data?.receipt_path;
  const receipt = useQuery({
    queryKey: ['admin-receipt', userId, receiptPath],
    enabled: Boolean(receiptPath),
    staleTime: 30_000,
    gcTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db().storage.from('payment-receipts').createSignedUrl(receiptPath!, 120);
      if (error || !data) throw new Error('The receipt could not be opened.');
      return data.signedUrl;
    },
  });
  function finish(toastTitle: string, message: string) {
    for (const key of ['admin-payments', 'admin-overview', 'admin-revenue', 'orders', 'plan-orders', 'payment-notices', 'member-purchase-status']) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
    toast.success(toastTitle);
    onSaved(message);
  }
  const review = useMutation({
    mutationFn: async ({ approve, note }: { approve: boolean; note: string }) => {
      const { error } = await db().rpc('admin_review_payment', { p_submission_id: id, p_approve: approve, p_note: note });
      if (error) throw new Error(paymentError(error.message));
    },
    onSuccess: (_, { approve }) => finish(
      approve ? 'Payment approved' : 'Payment rejected',
      approve ? 'Payment approved and access granted.' : 'Payment rejected. The member can see the reason in their order.',
    ),
  });
  const refund = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await db().rpc('admin_record_manual_refund', { p_order_id: orderId, p_reference: reference.trim(), p_reason: reason.trim() });
      if (error) throw new Error(paymentError(error.message));
    },
    onSuccess: () => finish('Refund recorded', 'Refund recorded and the access from this order revoked.'),
  });
  const busy = review.isPending || refund.isPending;
  const entry = detail.data;
  const order = entry?.orders;
  const paidTo = entry?.account_snapshot ?? entry?.payment_accounts;
  const mismatch = Boolean(order && entry?.amount_minor !== order.total_minor);
  const dirty = refunding && Boolean(reference || reason || sent);
  work.current = { busy, dirty };

  return (
    <DetailPanel title="Payment review" onDismiss={onClose} busy={busy} dirty={dirty}>
      {detail.isPending ? <LoadingBlock /> : detail.isError ? <ErrorNotice error={detail.error} onRetry={() => void detail.refetch()} /> : entry && <div className="@container space-y-4">
        <div className={cn('rounded-lg border p-3', mismatch ? 'border-warn/40 bg-warn-soft' : 'border-line bg-surface-2')}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted">Expected amount</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{order ? formatMinor(order.total_minor) : 'Unavailable'}</dd></div>
            <div><dt className="text-muted">Reported amount</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{formatMinor(entry.amount_minor)}</dd></div>
          </dl>
          {order && <p className="mt-2 flex items-center gap-1.5 text-sm">{mismatch
            ? <><TriangleAlert aria-hidden className="size-4 shrink-0 text-warn" />Differs by {formatMinor(Math.abs(entry.amount_minor - order.total_minor))}</>
            : <><CheckCircle2 aria-hidden className="size-4 shrink-0 text-long" />The amounts match</>}</p>}
        </div>
        <div className="grid gap-4 @lg:grid-cols-2">
          <dl className="grid grid-cols-2 content-start gap-3 text-sm wrap-anywhere @lg:grid-cols-1">
            <div className="col-span-full"><dt className="text-muted">Bank or wallet reference</dt><dd className="flex flex-wrap items-center gap-1 font-mono font-medium">{entry.reference_number}<CopyButton value={entry.reference_number} label="Copy bank or wallet reference" /></dd></div>
            <div><dt className="text-muted">Paid on</dt><dd>{formatDate(entry.paid_on)}</dd></div>
            <div><dt className="text-muted">Order reference</dt><dd className="font-mono">{paymentCode(entry.order_id)}</dd></div>
            <div><dt className="text-muted">Receiving account</dt><dd>{paidTo?.label ?? 'Unavailable'} {paidTo?.account_number && <span className="font-mono">{paidTo.account_number}</span>}</dd></div>
            <div><dt className="text-muted">Buyer</dt><dd>{entry.buyer ?? 'Member'} · {order?.order_items[0]?.title_snapshot ?? 'Order'}</dd></div>
          </dl>
          <section className="min-w-0 rounded-lg border border-line p-3" aria-label="Payment receipt">
            <h3 className="mb-2 text-sm font-semibold">Receipt</h3>
            {receipt.isPending ? <LoadingBlock label="Opening receipt" /> : receipt.isError ? <ErrorNotice error={receipt.error} onRetry={() => void receipt.refetch()} /> : <div className="space-y-1">
              {!entry.receipt_path.toLowerCase().endsWith('.pdf') && <a href={receipt.data} target="_blank" rel="noreferrer" aria-label="Open receipt image"><img src={receipt.data} alt="Submitted payment receipt" className="max-h-64 w-full rounded object-contain" /></a>}
              <a href={receipt.data} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center text-sm font-medium text-accent-text underline underline-offset-4 pointer-coarse:min-h-11">Open original receipt</a>
            </div>}
          </section>
        </div>
        {entry.remarks && <p className="text-sm"><span className="text-muted">Buyer’s remarks </span>{entry.remarks}</p>}
        {entry.review_note && <p className="text-sm"><span className="text-muted">Review note </span>{entry.review_note}{entry.reviewed_at && ` · ${formatDateTime(entry.reviewed_at)}`}</p>}
        {(review.error || refund.error) && <Notice kind="error">{(review.error ?? refund.error)?.message}</Notice>}
        {entry.status === 'submitted' && <div className="sticky -bottom-4 -mx-4 -mb-4 flex flex-wrap gap-2 border-t border-line bg-surface px-4 py-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 xl:-bottom-5 xl:-mx-5 xl:-mb-5 xl:px-5">
          <p className="basis-full text-sm text-muted">Compare the receipt with your statement. The member sees the reason if you reject it.</p>
          {mismatch && <div className="basis-full"><Notice kind="warn">The reported amount differs from the order total, so this payment can only be rejected.</Notice></div>}
          {order && !mismatch && <ReasonAction label="Approve" variant="primary" busy={busy} onConfirm={(note) => review.mutate({ approve: true, note })} />}
          <ReasonAction label="Reject" variant="danger" busy={busy} onConfirm={(note) => review.mutate({ approve: false, note })} />
        </div>}
        {entry.status === 'approved' && order?.status === 'paid' && (refunding ? (
          <form className="space-y-3 border-t border-line pt-4" onSubmit={(event) => {
            event.preventDefault();
            if (sent && !busy) refund.mutate(order.id);
          }}>
            <h3 className="font-semibold">Record full refund</h3>
            <p className="text-sm text-muted">Record the completed transfer of {formatMinor(order.total_minor)}. This revokes the access granted by this order.</p>
            <TextField label="Refund reference" value={reference} onChange={(event) => setReference(event.target.value)} minLength={3} maxLength={120} required />
            <TextArea label="Reason for refund" value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={500} rows={3} required />
            <Checkbox label="I already sent the full refund outside DrieNova" checked={sent} onChange={(event) => setSent(event.target.checked)} required />
            <div className="flex gap-2">
              <Button type="submit" variant="danger" loading={busy} disabled={!sent}>Record refund</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => { setRefunding(false); refund.reset(); }}>Cancel</Button>
            </div>
          </form>
        ) : <Button variant="secondary" onClick={() => setRefunding(true)}>Record refund</Button>)}
        {order?.status === 'refunded' && <Badge>Refunded</Badge>}
      </div>}
    </DetailPanel>
  );
}

export function ReviewQueue() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { userId } = useAuth();
  const queue = useWorkQueue().data;
  const work = useRef<OpenWork>({ busy: false, dirty: false });
  const confirmDiscard = useDiscardConfirm();
  // The list stays usable beside an open review, so leaving a half-written refund asks first.
  async function leaveOpenReview() {
    if (!selected) return true;
    return !work.current.busy && (!work.current.dirty || await confirmDiscard());
  }
  async function open(id: string) {
    if (id === selected || !await leaveOpenReview()) return;
    setNotice(null);
    setSelected(id);
  }
  const requested = params.get('status');
  const tab: Tab = requested && Object.hasOwn(tabs, requested) ? requested as Tab : 'submitted';
  const requestedPage = Number(params.get('page') ?? 0);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 0;
  const search = params.get('reference')?.trim().slice(0, 80) ?? '';
  const first = page * ADMIN_PAGE_SIZE;
  async function navigate(status: Tab, nextPage: number, reference = '') {
    if (!await leaveOpenReview()) return;
    setSelected(null);
    setParams({ status, ...(nextPage ? { page: String(nextPage) } : {}), ...(reference ? { reference } : {}) });
  }
  const rows = useQuery({
    queryKey: ['admin-payments', userId, tab, search, page],
    queryFn: async () => {
      if (tab === 'pending') {
        const { data, error } = await db().from('orders').select('id,created_at,total_minor,order_items(title_snapshot)')
          .eq('status', 'pending').eq('provider', 'manual').order('created_at', { ascending: true }).order('id').range(first, first + ADMIN_PAGE_SIZE);
        if (error) throw new Error(paymentError(error.message));
        return { pending: data as PendingOrder[], submissions: [] as ReviewSummary[] };
      }
      let query = db().from('payment_submissions').select('id,order_id,user_id,reference_number,amount_minor,created_at,orders(status,total_minor,order_items(title_snapshot))')
        .eq('status', tab).order('created_at', { ascending: tab === 'submitted' }).order('id').range(first, first + ADMIN_PAGE_SIZE);
      if (search) query = query.ilike('reference_number', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
      const { data, error } = await query;
      if (error) throw new Error(paymentError(error.message));
      const submissions = data as unknown as ReviewSummary[];
      const names = await fetchNames(submissions.map((row) => row.user_id));
      return { pending: [] as PendingOrder[], submissions: submissions.map((row) => ({ ...row, buyer: names[row.user_id ?? ''] })) };
    },
  });
  const visible = rows.data;
  const count = visible ? visible.submissions.length + visible.pending.length : 0;
  const results = rows.isPending ? <LoadingBlock /> : rows.isError ? <ErrorNotice error={rows.error} onRetry={() => void rows.refetch()} /> : count === 0 ? (
        <EmptyState title={search ? 'No matching payments' : tab === 'submitted' ? 'Nothing to review' : 'No orders on this page'}>
          {tab === 'submitted' && !search && 'New transfers appear here as soon as a member sends proof.'}
        </EmptyState>
      ) : tab === 'pending' ? <Table caption="Pending orders" head={['Order', 'Started', 'Amount']}>
        {visible?.pending.slice(0, ADMIN_PAGE_SIZE).map((order) => <tr key={order.id}>
          <td className="px-3 py-3"><span className="block font-medium">{order.order_items?.[0]?.title_snapshot ?? 'Order'}</span><span className="text-xs text-muted">{paymentCode(order.id)}</span></td>
          <td className="px-3 py-3 text-muted">{waited(order.created_at)}</td>
          <td className="px-3 py-3 tabular-nums">{formatMinor(order.total_minor)}</td>
        </tr>)}
      </Table> : <Table caption="Payment submissions" head={['Payment', 'Amount', '']}>
          {visible?.submissions.slice(0, ADMIN_PAGE_SIZE).map((row) => {
            const total = row.orders?.total_minor;
            return <tr key={row.id} className={cn('cursor-pointer', selected === row.id && 'bg-accent-soft hover:bg-accent-soft!')} onClick={() => void open(row.id)}>
              <td className="px-3 py-3 wrap-anywhere">
                <span className="block font-medium">{row.buyer ?? 'Member'}{row.orders?.order_items?.[0] && <span className="font-normal text-muted"> · {row.orders.order_items[0].title_snapshot}</span>}</span>
                <span className="text-xs text-muted">{row.reference_number} · {tab === 'submitted' ? `Sent ${waited(row.created_at).toLowerCase()}` : formatDate(row.created_at)}{row.orders?.status === 'refunded' && ' · Refunded'}</span>
              </td>
              <td className="px-3 py-3 tabular-nums">{formatMinor(row.amount_minor)}
                {total !== undefined && total !== row.amount_minor && <Badge tone="warn" className="mt-1 flex w-fit">Expected {formatMinor(total)}</Badge>}</td>
              <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Open payment ${row.reference_number}`} aria-current={selected === row.id || undefined}
                onClick={(event) => { event.stopPropagation(); void open(row.id); }}>Open</Button></td>
            </tr>;
          })}
        </Table>;
  return (
    <div className="space-y-4">
      <ViewTabs label="Payment status" tabs={tabs} value={tab} counts={{ submitted: queue?.reviews, pending: queue?.pending_orders }} onChange={(status) => void navigate(status, 0)} />
      {notice && <Notice kind="success">{notice}</Notice>}
      {tab === 'pending' ? results : <ListWithDetail placeholder="Open a payment to compare its receipt and amounts here."
        detail={selected && <PaymentReviewDialog key={selected} id={selected} work={work} onClose={() => setSelected(null)} onSaved={(message) => { setNotice(message); setSelected(null); }} />}>
      <form key={`${tab}/${search}`} className="mb-4 flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        void navigate(tab, 0, String(new FormData(event.currentTarget).get('reference') ?? '').trim());
      }}><TextField label="Payment reference" name="reference" type="search" defaultValue={search} maxLength={80} /><Button type="submit" variant="secondary">Search</Button>
        {search && <Button variant="ghost" onClick={() => void navigate(tab, 0)}>Clear</Button>}</form>
        {results}
      </ListWithDetail>}
      {visible && <ListPages page={page} hasNext={count > ADMIN_PAGE_SIZE} onPage={(next) => void navigate(tab, next, search)} />}
    </div>
  );
}
