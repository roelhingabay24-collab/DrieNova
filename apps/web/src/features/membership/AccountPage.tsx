import { formatDate, formatDateTime, formatMinor, validateDisplayName } from '@drienova/shared';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { accountUsername } from '@/lib/account-login';
import { db, friendlyError } from '@/lib/supabase';
import { useMemberships } from '@/features/learning/queries';
import { memberPaymentState, useMemberOrders } from '@/features/payments/memberOrders';
import { paymentCode } from '@/features/payments/provider';
import { ChangePasswordButton } from './ChangePasswordForm';
import { MemberNotifications } from './MemberNotifications';

export function AccountPage() {
  const { userId, email, displayName, session, refresh } = useAuth();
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
  const signOutOthers = useMutation({
    mutationFn: async () => {
      const { error } = await db().auth.signOut({ scope: 'others' });
      if (error) throw new Error('Could not sign out other devices. Try again.');
      toast.success('Signed out of other devices');
    },
  });

  const summary = memberships.data?.summary;
  const badge = summary ? membershipBadge(summary.state) : null;
  const shownName = displayName ?? username ?? email ?? 'Member';
  const memberSince = session?.user.created_at;

  return (
    <>
      <PageHeader title="Account" />
      <div className="space-y-8">
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-5">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-soft text-lg font-semibold text-accent-text">{initials(shownName)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold wrap-anywhere">{shownName}</p>
            <p className="text-sm text-muted wrap-anywhere">{username ? `@${username}` : email}</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:flex sm:gap-x-8">
            <div><dt className="text-xs text-muted">Membership</dt><dd className="mt-1">{badge ? <Badge tone={badge.tone}>{badge.label}</Badge> : <span className="text-muted">…</span>}</dd></div>
            {memberSince && <div><dt className="text-xs text-muted">Member since</dt><dd className="mt-1 font-medium">{formatDate(memberSince)}</dd></div>}
          </dl>
        </Card>

        <section aria-labelledby="profile">
          <h2 id="profile" className="mb-3 text-sm font-semibold">Profile</h2>
          <Card><ul className="divide-y divide-line">
            <SettingRow label={username ? 'Username' : 'Email'}><span className="wrap-anywhere">{username ?? email}</span></SettingRow>
            <SettingRow label="Display name" hint="Shown on your community comments.">
              <form className="flex flex-col gap-2 sm:flex-row sm:items-start" onSubmit={(e) => { e.preventDefault(); const v = validateDisplayName(name); setNameError(v); if (!v) rename.mutate(); }}>
                <TextField label="Display name" value={name} onChange={(e) => { setName(e.target.value); rename.reset(); }} error={nameError} maxLength={40}
                  className="sm:max-w-xs sm:flex-1 [&>label]:sr-only" />
                <Button type="submit" variant="secondary" loading={rename.isPending} disabled={name.trim() === (displayName ?? '')}>Save</Button>
              </form>
              {rename.isError && <Notice kind="error" className="mt-2">{(rename.error as Error).message}</Notice>}
            </SettingRow>
          </ul></Card>
        </section>

        <section aria-labelledby="security">
          <h2 id="security" className="mb-3 text-sm font-semibold">Security</h2>
          <Card><ul className="divide-y divide-line">
            <SettingRow label="Password" action={<ChangePasswordButton offerReset={!username} />}>
              <span className="text-muted">Requires your current password.</span>
            </SettingRow>
            <SettingRow label="Other devices" action={<Button size="sm" variant="secondary" loading={signOutOthers.isPending} onClick={() => signOutOthers.mutate()}>Sign out other devices</Button>}>
              <span className="text-muted">Ends every session except this one, for example on a shared or lost phone.</span>
              {signOutOthers.isError && <Notice kind="error" className="mt-2">{(signOutOthers.error as Error).message}</Notice>}
            </SettingRow>
          </ul></Card>
        </section>

        <section aria-labelledby="membership">
          <h2 id="membership" className="mb-3 text-sm font-semibold">Membership</h2>
          <Card><ul className="divide-y divide-line">
            <SettingRow label="Status" action={<Link to="/membership" className={rowLink}>{summary?.state === 'none' ? 'View plans' : 'Manage'}</Link>}>
              {memberships.isPending ? <LoadingBlock label="Loading membership" /> : memberships.isError ? <ErrorNotice error={memberships.error} onRetry={() => void memberships.refetch()} /> : (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={badge!.tone}>{badge!.label}</Badge>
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
        <p className="mb-3 text-sm text-muted">Keep your order reference handy if you have a payment issue. <Link to="/contact" className="font-medium text-accent-text underline">Contact support</Link></p>
        {orders.isPending ? <LoadingBlock /> : orders.isError ? <ErrorNotice error={orders.error} onRetry={() => orders.refetch()} /> :
         orders.data.rows.length === 0 ? <EmptyState title={page ? 'No orders on this page' : 'No orders yet'} action={page ? undefined : <ButtonLink to="/courses" variant="secondary" size="sm">Browse courses</ButtonLink>}>Purchases and renewals appear here.</EmptyState> : (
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

type MembershipState = 'active' | 'ending_soon' | 'expired' | 'none';
function membershipBadge(state: MembershipState): { tone: 'long' | 'warn' | 'short' | 'neutral'; label: string } {
  if (state === 'active') return { tone: 'long', label: 'Active' };
  if (state === 'ending_soon') return { tone: 'warn', label: 'Ending soon' };
  if (state === 'expired') return { tone: 'short', label: 'Expired' };
  return { tone: 'neutral', label: 'No membership' };
}

/** One initial, or two when the name has two words; works for display names, usernames and emails. */
export function initials(name: string): string {
  const words = name.replace(/@.*$/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 1);
  return letters.toUpperCase();
}

/** One settings row: label (with optional hint), value or control, and an optional action on the right. */
function SettingRow({ label, hint, children, action, align = 'center' }: { label: string; hint?: string; children: ReactNode; action?: ReactNode; align?: 'center' | 'start' }) {
  return (
    <li className={`grid gap-x-6 gap-y-1.5 px-4 py-3.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_auto] ${align === 'start' ? 'gap-y-3 sm:items-start' : 'sm:items-center'}`}>
      <div><span className="font-medium text-ink">{label}</span>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>
      <div className="min-w-0">{children}</div>
      {action && <div className="sm:justify-self-end">{action}</div>}
    </li>
  );
}
