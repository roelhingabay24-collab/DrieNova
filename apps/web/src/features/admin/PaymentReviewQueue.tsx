import { formatDate, formatDateTime, formatMinor, formatTimeRange } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import type { AccountSnapshot } from '@/features/payments/parts';
import { paymentCode, paymentError } from '@/features/payments/provider';
import { EditorDialog, ListPages, ReasonAction, Table } from './shared';

const PAYMENT_PAGE_SIZE = 5;
const PAYMENT_PAGE_SIZES = [5, 10, 20];

const tabs = { submitted: 'To review', approved: 'Approved', rejected: 'Rejected', pending: 'Pending orders' } as const;
type Tab = keyof typeof tabs;
type Status = Exclude<Tab, 'pending'>;
type Scope = 'all' | 'mentorship' | 'other';
type Items = { title_snapshot: string }[];
type ReviewSummary = { user_id?: string; name?: string; id: string; order_id: string; reference_number: string; amount_minor: number; created_at: string; orders?: { status: string; order_items?: Items } | null };
type PendingOrder = { user_id?: string; name?: string; id: string; created_at: string; total_minor: number; order_items?: Items };
type ReviewDetail = ReviewSummary & {
  status: Status; paid_on: string; user_id: string; receipt_path: string; remarks: string | null;
  reviewed_at: string | null; review_note: string | null; account_snapshot: AccountSnapshot | null;
  payment_accounts: { label: string; account_number: string } | null; buyer: string | null;
  orders: { id: string; status: string; total_minor: number; order_items: Items } | null;
};

/** Adds each buyer's display name, so staff see people and not only reference numbers. */
async function withNames<T extends { user_id?: string }>(rows: T[]): Promise<(T & { name?: string })[]> {
  const ids = [...new Set(rows.flatMap((r) => r.user_id ?? []))];
  if (!ids.length) return rows;
  const { data } = await db().from('profiles').select('id,display_name').in('id', ids);
  const names = new Map((data ?? []).map((p) => [p.id as string, p.display_name as string]));
  return rows.map((r) => ({ ...r, name: r.user_id ? names.get(r.user_id) : undefined }));
}

function PaymentReviewDialog({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: (message: string) => void }) {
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
    for (const key of ['admin-payments', 'admin-overview', 'admin-revenue', 'orders', 'plan-orders', 'payment-notices', 'member-purchase-status', 'admin-mentorship']) {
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

  return (
    <EditorDialog title="Payment review" onDismiss={onClose} busy={busy} dirty={refunding && Boolean(reference || reason || sent)}>
      {detail.isPending ? <LoadingBlock /> : detail.isError ? <ErrorNotice error={detail.error} onRetry={() => void detail.refetch()} /> : entry && <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section className="min-w-0 rounded-lg border border-line p-3" aria-label="Payment receipt">
            <h3 className="mb-2 text-sm font-semibold">Receipt</h3>
            {receipt.isPending ? <LoadingBlock label="Opening receipt" /> : receipt.isError ? <ErrorNotice error={receipt.error} onRetry={() => void receipt.refetch()} /> : <div className="space-y-2">
              {!entry.receipt_path.toLowerCase().endsWith('.pdf') && <a href={receipt.data} target="_blank" rel="noreferrer" aria-label="Open receipt image"><img src={receipt.data} alt="Submitted payment receipt" className="max-h-64 w-full rounded object-contain" /></a>}
              <a href={receipt.data} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-text underline">Open original receipt</a>
            </div>}
          </section>
          <dl className="grid content-start gap-3 rounded-lg bg-surface-2 p-3 text-sm wrap-anywhere">
            <div><dt className="text-muted">Buyer</dt><dd>{entry.buyer ?? 'Member'} · {order?.order_items[0]?.title_snapshot ?? 'Order'}</dd></div>
            <div><dt className="text-muted">Order reference</dt><dd className="font-mono">{paymentCode(entry.order_id)}</dd></div>
            <div><dt className="text-muted">Bank or wallet reference</dt><dd className="font-mono">{entry.reference_number}</dd></div>
            <div><dt className="text-muted">Expected amount</dt><dd className="tabular-nums">{order ? formatMinor(order.total_minor) : 'Unavailable'}</dd></div>
            <div><dt className="text-muted">Reported amount</dt><dd className="tabular-nums">{formatMinor(entry.amount_minor)} · {formatDate(entry.paid_on)}</dd></div>
            <div><dt className="text-muted">Receiving account</dt><dd>{paidTo?.label ?? 'Unavailable'} {paidTo?.account_number && <span className="font-mono">{paidTo.account_number}</span>}</dd></div>
          </dl>
        </div>
        {entry.remarks && <p className="text-sm"><span className="text-muted">Buyer’s remarks </span>{entry.remarks}</p>}
        {entry.review_note && <p className="text-sm"><span className="text-muted">Review note </span>{entry.review_note}{entry.reviewed_at && ` · ${formatDateTime(entry.reviewed_at)}`}</p>}
        {(review.error || refund.error) && <Notice kind="error">{(review.error ?? refund.error)?.message}</Notice>}
        {entry.status === 'submitted' && <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <p className="basis-full text-sm text-muted">Compare the receipt with your statement. The member sees the reason if you reject it.</p>
          {mismatch && <div className="basis-full"><Notice kind="warn">The reported amount differs from the order total.</Notice></div>}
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
    </EditorDialog>
  );
}

export function ReviewQueue() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { userId } = useAuth();
  const requested = params.get('status');
  const tab: Tab = requested && Object.hasOwn(tabs, requested) ? requested as Tab : 'submitted';
  const requestedPage = Number(params.get('page') ?? 0);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 0;
  const search = params.get('reference')?.trim().slice(0, 80) ?? '';
  const session = /^[0-9a-f-]{36}$/i.test(params.get('session') ?? '') ? params.get('session')! : '';
  const asked = params.get('for');
  const scope: Scope = session || asked === 'mentorship' ? 'mentorship' : asked === 'other' ? 'other' : 'all';
  const [size, setSize] = useState(PAYMENT_PAGE_SIZE);
  const first = page * size;
  function navigate(status: Tab, nextPage: number, reference = '', to: { scope: Scope; session: string } = { scope, session }) {
    setParams({
      status, ...(to.scope !== 'all' ? { for: to.scope } : {}), ...(to.session ? { session: to.session } : {}),
      ...(nextPage ? { page: String(nextPage) } : {}), ...(reference ? { reference } : {}),
    });
  }
  const sessions = useQuery({
    queryKey: ['admin-mentorship', userId, 'payment-filter'],
    enabled: scope === 'mentorship',
    queryFn: async () => {
      const { data, error } = await db().from('mentorship_sessions').select('id,topic,starts_at,ends_at').order('starts_at', { ascending: false }).limit(100);
      if (error) throw new Error(paymentError(error.message));
      return data as { id: string; topic: string; starts_at: string; ends_at: string }[];
    },
  });
  const rows = useQuery({
    queryKey: ['admin-payments', userId, tab, search, page, scope, session],
    queryFn: async () => {
      if (tab === 'pending') {
        let orders = db().from('orders').select(`id,user_id,created_at,total_minor,order_items${scope === 'all' ? '' : '!inner'}(title_snapshot)${session ? ',mentorship_bookings!inner(session_id)' : ''}`, { count: 'exact' })
          .eq('status', 'pending').eq('provider', 'manual');
        if (session) orders = orders.eq('mentorship_bookings.session_id', session);
        else if (scope !== 'all') orders = orders.filter('order_items.product_kind', scope === 'mentorship' ? 'eq' : 'neq', 'mentorship');
        const { data, error, count: total } = await orders.order('created_at', { ascending: true }).order('id').range(first, first + size);
        if (error) throw new Error(paymentError(error.message));
        return { total, pending: await withNames(data as unknown as PendingOrder[]), submissions: [] as ReviewSummary[] };
      }
      let query = db().from('payment_submissions')
        .select(`id,order_id,user_id,reference_number,amount_minor,created_at,orders${scope === 'all' ? '' : '!inner'}(status,order_items${scope === 'all' ? '' : '!inner'}(title_snapshot)${session ? ',mentorship_bookings!inner(session_id)' : ''})`, { count: 'exact' })
        .eq('status', tab).order('created_at', { ascending: tab === 'submitted' }).order('id').range(first, first + size);
      if (session) query = query.eq('orders.mentorship_bookings.session_id', session);
      else if (scope !== 'all') query = query.filter('orders.order_items.product_kind', scope === 'mentorship' ? 'eq' : 'neq', 'mentorship');
      if (search) query = query.ilike('reference_number', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
      const { data, error, count: total } = await query;
      if (error) throw new Error(paymentError(error.message));
      return { total, pending: [] as PendingOrder[], submissions: await withNames(data as unknown as ReviewSummary[]) };
    },
  });
  const visible = rows.data;
  const count = visible ? visible.submissions.length + visible.pending.length : 0;
  return (
    <div className="space-y-4">
      <nav aria-label="Payment status" className="grid grid-cols-2 gap-1 border-b border-line sm:flex">
        {(Object.keys(tabs) as Tab[]).map((status) => <button key={status} type="button" aria-current={tab === status ? 'page' : undefined} onClick={() => navigate(status, 0)}
          className={`min-h-11 shrink-0 cursor-pointer border-b-2 px-3 text-sm transition-colors hover:text-ink ${tab === status ? 'border-accent font-semibold text-ink' : 'border-transparent text-muted'}`}>{tabs[status]}</button>)}
      </nav>
      {notice && <Notice kind="success">{notice}</Notice>}
      <div className="flex flex-wrap items-end gap-3">
        <SelectField className="max-sm:w-full sm:w-56" label="Payments for" value={scope} onChange={(event) => navigate(tab, 0, search, { scope: event.target.value as Scope, session: '' })}>
          <option value="all">Everything</option><option value="mentorship">Mentorship</option><option value="other">Courses and memberships</option>
        </SelectField>
        {scope === 'mentorship' && <SelectField label="Session" className="min-w-0 max-w-full" value={session} onChange={(event) => navigate(tab, 0, search, { scope, session: event.target.value })}>
          <option value="">All sessions</option>
          {session && !sessions.data?.some((row) => row.id === session) && <option value={session}>Selected session</option>}
          {sessions.data?.map((row) => <option key={row.id} value={row.id}>{row.topic}, {formatTimeRange(row.starts_at, row.ends_at)}</option>)}
        </SelectField>}
      {tab !== 'pending' && <form key={`${tab}/${search}`} className="flex items-end gap-2 max-sm:w-full sm:ml-auto" onSubmit={(event) => {
        event.preventDefault();
        navigate(tab, 0, String(new FormData(event.currentTarget).get('reference') ?? '').trim());
      }}><TextField className="min-w-0 flex-1 sm:w-60" label="Payment reference" name="reference" type="search" defaultValue={search} maxLength={80} /><Button type="submit" variant="secondary">Search</Button>
        {search && <Button variant="ghost" onClick={() => navigate(tab, 0)}>Clear</Button>}</form>}
      </div>
      <div>
        {rows.isPending ? <LoadingBlock /> : rows.isError ? <ErrorNotice error={rows.error} onRetry={() => void rows.refetch()} /> : count === 0 ? (
          <EmptyState title={search ? 'No matching payments' : tab === 'submitted' ? 'Nothing to review' : 'No orders on this page'} />
        ) : tab === 'pending' ? <Table caption="Pending orders" head={['Order', 'Amount']}>
          {visible?.pending.slice(0, size).map((order) => <tr key={order.id}>
            <td className="px-3 py-3"><span className="block font-medium">{order.order_items?.[0]?.title_snapshot ?? 'Order'}</span><span className="text-xs text-muted">{order.name && `${order.name} · `}{paymentCode(order.id)}</span></td>
            <td className="px-3 py-3 tabular-nums">{formatMinor(order.total_minor)}</td>
          </tr>)}
        </Table> : <Table caption="Payment submissions" head={['Payment', 'Amount', '']}>
          {visible?.submissions.slice(0, size).map((row) => <tr key={row.id}>
            <td className="px-3 py-3 wrap-anywhere">{row.name && <span className="block font-medium">{row.name}</span>}<span className={row.name ? 'block text-sm' : 'block font-medium'}>{row.reference_number}</span><span className="text-xs text-muted">{row.orders?.order_items?.[0] && `${row.orders.order_items[0].title_snapshot} · `}{formatDate(row.created_at)}{row.orders?.status === 'refunded' && ' · Refunded'}</span></td>
            <td className="px-3 py-3 tabular-nums">{formatMinor(row.amount_minor)}</td>
            <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Open payment ${row.reference_number}`} onClick={() => setSelected(row.id)}>Open</Button></td>
          </tr>)}
        </Table>}
        {visible && <ListPages page={page} hasNext={count > size} total={visible.total} size={size} noun={tab === 'pending' ? 'orders' : 'payments'} sizes={PAYMENT_PAGE_SIZES} onSize={setSize} onPage={(next) => navigate(tab, next, search)} />}
      </div>
      {selected && <PaymentReviewDialog key={selected} id={selected} onClose={() => setSelected(null)} onSaved={(message) => { setNotice(message); setSelected(null); }} />}
    </div>
  );
}
