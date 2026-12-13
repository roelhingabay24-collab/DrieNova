import { formatDate, formatDateTime, formatMinor, validateDisplayName } from '@drienova/shared';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { accountUsername } from '@/lib/account-login';
import { db, friendlyError } from '@/lib/supabase';
import { useMemberships } from '@/features/learning/queries';
import { memberPaymentState, useMemberOrders } from '@/features/payments/memberOrders';
import { paymentCode } from '@/features/payments/provider';
import { MemberNotifications } from './MemberNotifications';

export function AccountPage() {
  const { userId, email, displayName, refresh } = useAuth();
  const username = accountUsername(email);
  const toast = useToast();
  const [name, setName] = useState(displayName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const memberships = useMemberships();
  const [page, setPage] = useState(0);
  const orders = useMemberOrders({ page });
  const rename = useMutation({
    mutationFn: async () => {
      const { error } = await db().from('profiles').update({ display_name: name.trim() }).eq('id', userId!);
      if (error) throw new Error(friendlyError(error));
      await refresh();
      toast.success('Display name saved');
    },
  });

  return (
    <>
      <PageHeader title="Account" />
      <div className="space-y-8">
        <section aria-labelledby="profile">
          <h2 id="profile" className="mb-3 text-sm font-semibold">Profile</h2>
          <Card><ul className="divide-y divide-line">
            <SettingRow label="Signed in as"><span className="wrap-anywhere">{username ?? email}</span></SettingRow>
            <SettingRow label="Display name">
              <form className="flex flex-col gap-2 sm:flex-row sm:items-start" onSubmit={(e) => { e.preventDefault(); const v = validateDisplayName(name); setNameError(v); if (!v) rename.mutate(); }}>
                <TextField label="Display name" value={name} onChange={(e) => { setName(e.target.value); rename.reset(); }} error={nameError} maxLength={40}
                  className="sm:max-w-xs sm:flex-1 [&>label]:sr-only" />
                <Button type="submit" variant="secondary" loading={rename.isPending} disabled={name.trim() === (displayName ?? '')}>Save</Button>
              </form>
              {rename.isError && <Notice kind="error" className="mt-2">{(rename.error as Error).message}</Notice>}
            </SettingRow>
            <SettingRow label="Password" action={<Link to={username ? '/reset-password' : '/forgot-password'} className={rowLink}>Change password</Link>}>
              <span className="text-muted">Choose a new password at any time.</span>
            </SettingRow>
          </ul></Card>
        </section>

        <section aria-labelledby="membership">
          <h2 id="membership" className="mb-3 text-sm font-semibold">Membership</h2>
          <Card><ul className="divide-y divide-line">
            <SettingRow label="Status" action={<Link to="/membership" className={rowLink}>{memberships.data?.summary.state === 'none' ? 'View plans' : 'Manage'}</Link>}>
              {memberships.isPending ? <LoadingBlock label="Loading membership" /> : memberships.isError ? <ErrorNotice error={memberships.error} onRetry={() => void memberships.refetch()} /> : (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={memberships.data.summary.state === 'active' ? 'long' : memberships.data.summary.state === 'ending_soon' ? 'warn' : memberships.data.summary.state === 'expired' ? 'short' : 'neutral'}>
                    {memberships.data.summary.state === 'active' ? 'Active' : memberships.data.summary.state === 'ending_soon' ? 'Ending soon' : memberships.data.summary.state === 'expired' ? 'Expired' : 'No membership'}
                  </Badge>
                  <span className="text-muted">
                    {memberships.data.summary.activeUntil ? `Active until ${formatDate(memberships.data.summary.activeUntil)}` : memberships.data.summary.state === 'expired' ? 'Your membership has ended' : 'Renewal and payment status are on the Membership page'}
                  </span>
                </span>
              )}
            </SettingRow>
          </ul></Card>
        </section>

        <MemberNotifications />
      </div>

      <section aria-labelledby="orders" className="mt-8">
        <h2 id="orders" className="mb-1 text-sm font-semibold">Orders</h2>
        <p className="mb-3 text-sm text-muted">Keep your order reference handy if you have a payment issue. <Link to="/legal/payments" className="font-medium text-accent-text underline">Payment help</Link></p>
        {orders.isPending ? <LoadingBlock /> : orders.isError ? <ErrorNotice error={orders.error} onRetry={() => orders.refetch()} /> :
         orders.data.rows.length === 0 ? <EmptyState title={page ? 'No orders on this page' : 'No orders yet'}>Purchases and renewals appear here.</EmptyState> : (
          <Card><ul aria-label="Your orders" className="divide-y divide-line">
            {orders.data.rows.map((o) => {
              const state = memberPaymentState(o);
              return <li key={o.id} className="grid gap-2 p-4 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere">{o.order_items?.[0]?.title_snapshot ?? 'Order'}</p>
                  <p className="text-xs text-muted">{formatDateTime(o.created_at)}{o.provider === 'manual' && <> · <span className="font-mono">{paymentCode(o.id)}</span></>}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2"><span className="tabular-nums">{formatMinor(o.total_minor)}</span><Badge tone={state.tone}>{state.label}</Badge>
                  {o.discount_minor > 0 && <span className="basis-full text-xs text-muted">Discount {formatMinor(o.discount_minor)}</span>}
                </div>
                {o.provider === 'manual' && <Link to={`/checkout/${o.id}`} className="w-fit font-medium text-accent-text hover:underline">{state.action}</Link>}
              </li>;
            })}
          </ul></Card>
        )}
        {(page > 0 || orders.data?.hasNext) && <nav aria-label="Order pages" className="mt-3 flex items-center gap-3">
          <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted">Page {page + 1}</span>
          <Button size="sm" variant="secondary" disabled={!orders.data?.hasNext} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>}
      </section>
    </>
  );
}

const rowLink = 'text-sm font-medium text-accent-text underline-offset-4 hover:underline';

/** One settings row: label, value or control, and an optional action on the right. */
function SettingRow({ label, children, action }: { label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <li className="grid gap-x-6 gap-y-1.5 px-4 py-3.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-center">
      <span className="font-medium text-ink">{label}</span>
      <div className="min-w-0">{children}</div>
      {action && <div className="sm:justify-self-end">{action}</div>}
    </li>
  );
}
