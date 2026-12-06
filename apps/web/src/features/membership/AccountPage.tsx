import { formatDate, formatDateTime, formatMinor, validateDisplayName, type Order } from '@drienova/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError, isConfigured } from '@/lib/supabase';
import { useMemberships } from '@/features/learning/queries';

const statusTone: Record<Order['status'], 'long' | 'short' | 'neutral' | 'warn'> = {
  paid: 'long', pending: 'warn', failed: 'short', expired: 'neutral', cancelled: 'neutral', refunded: 'neutral', disputed: 'short',
};

function OrderStatus({ order }: { order: Order & { provider: string; payment_submissions: { status: string }[] } }) {
  if (order.status === 'pending' && order.provider === 'manual') {
    return order.payment_submissions.some((p) => p.status === 'submitted')
      ? <Badge tone="warn">Under review</Badge>
      : <Badge tone="warn">Awaiting payment</Badge>;
  }
  return <Badge tone={statusTone[order.status]}>{order.status[0]!.toUpperCase() + order.status.slice(1)}</Badge>;
}

export function AccountPage() {
  const { userId, email, displayName, refresh } = useAuth();
  const [name, setName] = useState(displayName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const memberships = useMemberships();
  const orders = useQuery({
    queryKey: ['orders', userId],
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db().from('orders')
        .select('id, status, provider, subtotal_minor, discount_minor, total_minor, currency, created_at, paid_at, order_items(title_snapshot, product_kind), payment_submissions(status)')
        .eq('user_id', userId!).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      return data as unknown as (Order & { provider: string; payment_submissions: { status: string }[] })[];
    },
  });
  const rename = useMutation({
    mutationFn: async () => {
      const { error } = await db().from('profiles').update({ display_name: name.trim() }).eq('id', userId!);
      if (error) throw new Error(friendlyError(error));
      await refresh();
    },
  });

  return (
    <>
      <PageHeader eyebrow="Account" title="Your account" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Profile</h2>
          <p className="mt-1 text-sm text-muted">Signed in as {email}</p>
          <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); const v = validateDisplayName(name); setNameError(v); if (!v) rename.mutate(); }}>
            <TextField label="Display name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} maxLength={40} />
            {rename.isSuccess && <Notice kind="success">Display name saved.</Notice>}
            {rename.isError && <Notice kind="error">{(rename.error as Error).message}</Notice>}
            <Button type="submit" variant="secondary" loading={rename.isPending}>Save name</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold">Membership</h2>
          {memberships.isPending ? <LoadingBlock /> : memberships.isError ? <ErrorNotice error={memberships.error} /> : (
            <p className="mt-2 text-sm text-muted">
              {memberships.data.summary.activeUntil ? `Active until ${formatDate(memberships.data.summary.activeUntil)}.` : memberships.data.summary.state === 'expired' ? 'Your membership has ended.' : 'No membership yet.'}
            </p>
          )}
          <Link to="/membership" className="mt-3 inline-block text-sm font-medium text-accent-text underline-offset-4 hover:underline">Plan, renewal and payment status</Link>
        </Card>
      </div>

      <section aria-labelledby="orders" className="mt-8">
        <h2 id="orders" className="mb-3 text-xl font-semibold">Orders</h2>
        {orders.isPending ? <LoadingBlock /> : orders.isError ? <ErrorNotice error={orders.error} onRetry={() => orders.refetch()} /> :
         orders.data.length === 0 ? <EmptyState title="No orders yet">Purchases and renewals will be listed here.</EmptyState> : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Your orders</caption>
              <thead className="border-b border-line text-xs font-semibold text-muted">
                <tr><th scope="col" className="px-4 py-3">Item</th><th scope="col" className="px-4 py-3">Date</th><th scope="col" className="px-4 py-3 text-right">Total</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3"><span className="sr-only">Payment</span></th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.data.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3">{o.order_items?.[0]?.title_snapshot ?? 'Order'}{o.discount_minor > 0 && <span className="block text-xs text-muted">Discount {formatMinor(o.discount_minor)}</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(o.created_at)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular">{formatMinor(o.total_minor)}</td>
                    <td className="px-4 py-3"><OrderStatus order={o} /></td>
                    <td className="px-4 py-3 text-right">
                      {o.provider === 'manual' && (
                        <Link to={`/checkout/${o.id}`} className="whitespace-nowrap text-sm font-medium text-accent-text hover:underline">
                          {o.status === 'pending' && !o.payment_submissions.some((p) => p.status === 'submitted') ? 'Pay now' : 'Details'}
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>
    </>
  );
}
