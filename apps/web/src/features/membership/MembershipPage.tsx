import { formatDate, formatDateTime, formatPrice, type Plan } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, QrCode } from 'lucide-react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';
import { usePlans } from '../catalog/queries';
import { useCheckout } from '../checkout/useCheckout';
import { useMemberships } from '../learning/queries';

interface PlanOrder {
  id: string; status: string; total_minor: number; created_at: string; paid_at: string | null; expires_at?: string | null;
  order_items: { title_snapshot: string; product_kind: string }[];
  payment_submissions: { status: 'submitted' | 'approved' | 'rejected'; review_note: string | null; created_at: string }[];
}

/** Membership orders and where each payment stands. Course purchases stay on the Account page. */
function usePlanOrders() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['plan-orders', userId],
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db().from('orders')
        .select('id, status, total_minor, created_at, paid_at, order_items(title_snapshot, product_kind), payment_submissions(status, review_note, created_at)')
        .eq('user_id', userId!).order('created_at', { ascending: false }).limit(20);
      if (error) throw error;
      return (data as unknown as PlanOrder[]).filter((o) => o.order_items.some((i) => i.product_kind === 'plan'));
    },
  });
}

function paymentState(o: PlanOrder): { label: string; tone: 'long' | 'warn' | 'short' | 'neutral'; detail: string } {
  const latest = [...o.payment_submissions].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (o.status === 'paid') return { label: 'Verified', tone: 'long', detail: `Verified ${o.paid_at ? formatDate(o.paid_at) : ''}`.trim() };
  if (o.status === 'pending' && latest?.status === 'submitted') return { label: 'Under review', tone: 'warn', detail: 'We are checking your transfer. This usually takes up to one business day.' };
  if (o.status === 'pending' && latest?.status === 'rejected') return { label: 'Not verified', tone: 'short', detail: latest.review_note ? `Reason: ${latest.review_note}` : 'Open the order to send the transfer details again.' };
  if (o.status === 'pending') return { label: 'Awaiting payment', tone: 'warn', detail: 'Transfer the exact amount, then send the reference and receipt.' };
  return { label: o.status[0]!.toUpperCase() + o.status.slice(1), tone: 'neutral', detail: '' };
}

function Benefits({ plan, courses }: { plan: Pick<Plan, 'includes_trade_feed' | 'includes_community'> | null; courses: string[] }) {
  const items = [
    'Membership videos in the Video Library',
    ...(plan?.includes_trade_feed ? ['The mentor’s trading journal'] : []),
    ...(plan?.includes_community !== false ? ['The private community'] : []),
    ...courses.map((c) => `${c}, while your membership is active`),
  ];
  return (
    <ul className="space-y-2 text-sm">
      {items.map((b) => <li key={b} className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> {b}</li>)}
    </ul>
  );
}

const STATE: Record<string, { label: string; tone: 'long' | 'warn' | 'neutral' | 'short' }> = {
  active: { label: 'Active', tone: 'long' }, ending_soon: { label: 'Ending soon', tone: 'warn' }, expired: { label: 'Expired', tone: 'short' }, none: { label: 'No membership', tone: 'neutral' },
};

export function MembershipPage() {
  const m = useMemberships();
  const plans = usePlans();
  const orders = usePlanOrders();
  const checkout = useCheckout();

  if (m.isPending) return <LoadingBlock label="Loading membership" />;
  if (m.isError) return <ErrorNotice error={m.error} onRetry={() => m.refetch()} />;
  const { rows, summary } = m.data;
  const live = summary.state === 'active' || summary.state === 'ending_soon';
  const now = Date.now();
  const current = rows.find((r) => !r.revoked_at && new Date(r.starts_at).getTime() <= now && new Date(r.ends_at).getTime() > now) ?? rows.find((r) => !r.revoked_at) ?? null;
  // Start of the current unbroken run of periods (renewals extend it).
  const activeSince = live ? rows.filter((r) => !r.revoked_at && new Date(r.starts_at).getTime() <= now).reduce<string | null>((acc, r) => (!acc || r.starts_at < acc ? r.starts_at : acc), null) : null;
  const daysLeft = summary.activeUntil ? Math.max(0, Math.ceil((new Date(summary.activeUntil).getTime() - now) / 86_400_000)) : 0;
  const currentPlan = current?.plans ?? null;
  const includedCourses = (current?.plans?.plan_courses ?? []).map((pc) => pc.courses?.title).filter(Boolean) as string[];
  const open = orders.data?.find((o) => o.status === 'pending');
  const st = STATE[summary.state]!;

  return (
    <>
      <PageHeader title="Membership" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <section aria-labelledby="status" className="rounded-lg border border-line p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="status" className="text-sm text-muted">Current plan</h2>
                <p className="mt-1 text-lg font-semibold">{live ? current?.plans?.name ?? 'Membership' : summary.state === 'expired' ? current?.plans?.name ?? 'Membership' : 'None yet'}</p>
              </div>
              <Badge tone={st.tone}>{st.label}</Badge>
            </div>
            {live ? (
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
                <div><dt className="text-muted">Active since</dt><dd className="mt-0.5 font-medium">{activeSince ? formatDate(activeSince) : '—'}</dd></div>
                <div><dt className="text-muted">Expires</dt><dd className="mt-0.5 font-medium">{formatDate(summary.activeUntil!)}</dd></div>
                <div><dt className="text-muted">Days left</dt><dd className={`mt-0.5 font-medium ${summary.state === 'ending_soon' ? 'text-warn' : ''}`}>{daysLeft}</dd></div>
              </dl>
            ) : summary.state === 'expired' ? (
              <p className="mt-3 text-sm text-muted">Ended {summary.lastEndedAt ? formatDate(summary.lastEndedAt) : ''}. Membership videos, the journal and the community are locked until you renew. Courses you bought stay yours.</p>
            ) : (
              <p className="mt-3 text-sm text-muted">Membership unlocks the membership videos, the trading journal and the community.</p>
            )}
            {(live || summary.state === 'expired') && (
              <div className="mt-5 border-t border-line pt-4"><Benefits plan={currentPlan} courses={includedCourses} /></div>
            )}
          </section>

          <section aria-labelledby="payments">
            <h2 id="payments" className="mb-3 text-sm font-semibold">Payment status</h2>
            {orders.isPending ? <LoadingBlock /> : orders.isError ? <ErrorNotice error={orders.error} onRetry={() => orders.refetch()} /> :
             orders.data.length === 0 ? <EmptyState title="No membership payments yet">Your renewals and their verification status appear here.</EmptyState> : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {orders.data.map((o) => {
                  const ps = paymentState(o);
                  return (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span className="min-w-0">
                        <span className="font-medium">{o.order_items[0]?.title_snapshot ?? 'Membership'}</span> <span className="text-muted">· {formatPrice(o.total_minor)} · {formatDateTime(o.created_at)}</span>
                        {ps.detail && <span className="block text-xs text-muted">{ps.detail}</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        <Badge tone={ps.tone}>{ps.label}</Badge>
                        {o.status === 'pending' && <ButtonLink to={`/checkout/${o.id}`} size="sm" variant="secondary">{ps.label === 'Under review' ? 'Details' : 'Pay now'}</ButtonLink>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {rows.length > 0 && (
            <section aria-labelledby="history">
              <h2 id="history" className="mb-3 text-sm font-semibold">Membership periods</h2>
              <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                {rows.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span>{r.plans?.name ?? 'Plan'} <span className="text-muted">· {formatDate(r.starts_at)} – {formatDate(r.ends_at)}</span></span>
                    {r.revoked_at ? <Badge tone="short">Revoked</Badge> : new Date(r.ends_at).getTime() < now ? <Badge>Ended</Badge> :
                     new Date(r.starts_at).getTime() > now ? <Badge tone="accent">Queued</Badge> : <Badge tone="long">Active</Badge>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <section aria-labelledby="renew" className="rounded-lg border border-line p-5">
            <h2 id="renew" className="font-semibold">{live ? 'Renew' : summary.state === 'expired' ? 'Renew your membership' : 'Join'}</h2>
            <p className="mt-1 text-sm text-muted">{live ? 'New days start after your current period ends. Nothing renews automatically.' : 'Nothing renews automatically: you pay for each period.'}</p>
            {open && <Notice kind="info" className="mt-3">You have an unfinished order. <Link to={`/checkout/${open.id}`} className="font-medium underline">Continue it</Link> instead of starting another.</Notice>}
            {plans.isPending ? <LoadingBlock /> : plans.isError ? <ErrorNotice error={plans.error} /> : (
              <ul className="mt-4 space-y-2">
                {plans.data.map((p) => (
                  <li key={p.id} className="rounded-lg border border-line px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm"><span className="font-medium">{p.name}</span><span className="block text-muted">{formatPrice(p.price_minor)} · {p.duration_days} days</span></span>
                      <Button size="sm" variant={live ? 'secondary' : 'primary'} loading={checkout.isPending && checkout.variables?.productId === p.id}
                        onClick={() => checkout.mutate({ kind: 'plan', productId: p.id })}>{live || summary.state === 'expired' ? 'Renew' : 'Join'}</Button>
                    </div>
                    <details className="mt-2 border-t border-line pt-2">
                      <summary className="cursor-pointer text-sm font-medium text-accent-text">Included benefits</summary>
                      <div className="pt-2"><Benefits plan={p} courses={p.courseTitles} /></div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
            {checkout.isError && <Notice kind="error" className="mt-3">{(checkout.error as Error).message}</Notice>}
          </section>

          <section aria-labelledby="how-to-pay" className="rounded-lg border border-line p-5">
            <h2 id="how-to-pay" className="flex items-center gap-2 font-semibold"><QrCode aria-hidden className="size-4" /> How to pay</h2>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-muted">
              <li>Choose a plan. We create an order with your payment code.</li>
              <li>Scan our bank or e-wallet QR code, or transfer to the account shown. Pay the exact amount.</li>
              <li>Send the reference number and a screenshot of your receipt.</li>
              <li>We verify the transfer by hand, usually within one business day. Your days start then.</li>
            </ol>
            <p className="mt-3 text-xs text-muted">No cards, no payment gateway and no automatic deductions. See <Link to="/legal/payments" className="underline">Payments and refunds</Link>.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
