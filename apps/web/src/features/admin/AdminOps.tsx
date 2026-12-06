import { formatDate, formatDateTime, formatMinor, parsePesoToMinor, validatePromoCode } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Checkbox, SelectField, TextField } from '@/components/ui/field';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { ReasonAction, Section, Table } from './shared';

const DAY = 86_400_000;

// ------------------------------------------------------------------ overview

export function AdminOverviewPage() {
  const stats = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * DAY).toISOString();
      const head = { count: 'exact' as const, head: true };
      const [courses, reports, pending, trades, revenue] = await Promise.all([
        db().from('courses').select('id', head).eq('status', 'published'),
        db().from('reports').select('id', head).eq('status', 'open'),
        db().from('orders').select('id', head).eq('status', 'pending'),
        db().from('trade_posts').select('id', head).gt('expires_at', new Date().toISOString()),
        db().rpc('admin_revenue_summary', { p_from: since, p_to: new Date().toISOString() }),
      ]);
      const rows = (revenue.data ?? []) as { gross_minor: number; paid_orders: number }[];
      return {
        courses: courses.count ?? 0, reports: reports.count ?? 0, pending: pending.count ?? 0, trades: trades.count ?? 0,
        revenue: rows.reduce((s, r) => s + Number(r.gross_minor), 0), orders: rows.reduce((s, r) => s + Number(r.paid_orders), 0),
      };
    },
  });
  const tiles = stats.data ? [
    { label: 'Paid revenue, last 30 days', value: formatMinor(stats.data.revenue), to: '/admin/revenue', note: `${stats.data.orders} paid orders` },
    { label: 'Posts in the member feed', value: String(stats.data.trades), to: '/admin/trades' },
    { label: 'Open reports', value: String(stats.data.reports), to: '/admin/moderation' },
    { label: 'Pending orders', value: String(stats.data.pending), to: '/admin/revenue', note: 'Awaiting payment confirmation' },
    { label: 'Published courses', value: String(stats.data.courses), to: '/admin/courses' },
  ] : [];
  return (
    <>
      <PageHeader eyebrow="Admin" title="Overview">Figures come straight from the database. Revenue counts verified, paid orders only.</PageHeader>
      {stats.isPending ? <LoadingBlock /> : stats.isError ? <ErrorNotice error={stats.error} onRetry={() => stats.refetch()} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => (
            <Link key={t.label} to={t.to} className="rounded-xl border border-line bg-surface p-5 transition-colors hover:border-accent">
              <p className="text-sm text-muted">{t.label}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular">{t.value}</p>
              {t.note && <p className="mt-1 text-xs text-muted">{t.note}</p>}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ promotions

interface Promotion {
  id: string; code: string | null; label: string; enabled: boolean; discount_type: 'fixed' | 'percent'; discount_value: number;
  scope: 'all' | 'course' | 'plan'; scope_product_id: string | null; starts_at: string | null; ends_at: string | null; max_redemptions: number | null;
}

export function AdminPromotionsPage() {
  const qc = useQueryClient();
  const promos = useQuery({
    queryKey: ['admin-promos'],
    queryFn: async () => {
      const [p, used] = await Promise.all([
        db().from('promotions').select('*').order('created_at', { ascending: false }),
        db().from('promotion_redemptions').select('promotion_id').eq('state', 'committed'),
      ]);
      if (p.error) throw p.error;
      const counts = new Map<string, number>();
      (used.data ?? []).forEach((r) => counts.set(r.promotion_id as string, (counts.get(r.promotion_id as string) ?? 0) + 1));
      return (p.data as Promotion[]).map((x) => ({ ...x, used: counts.get(x.id) ?? 0 }));
    },
  });
  const products = useQuery({
    queryKey: ['admin-products'],
    queryFn: async () => {
      const [c, p] = await Promise.all([db().from('courses').select('id, title'), db().from('plans').select('id, name')]);
      return { courses: c.data ?? [], plans: p.data ?? [] };
    },
  });
  const empty = { code: '', label: '', type: 'percent', value: '', scope: 'all', product: '', starts: '', ends: '', max: '', enabled: false };
  const [f, setF] = useState(empty);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const code = f.code.trim().toUpperCase();
      if (code && validatePromoCode(code)) throw new Error(validatePromoCode(code)!);
      const value = f.type === 'percent' ? Number(f.value) : parsePesoToMinor(f.value);
      if (!value || (f.type === 'percent' && (value < 1 || value > 100 || !Number.isInteger(value)))) throw new Error(f.type === 'percent' ? 'Percent must be a whole number from 1 to 100.' : 'Enter a peso amount.');
      if (f.scope !== 'all' && !f.product) throw new Error('Choose the product this promotion applies to.');
      const { error: e } = await db().from('promotions').insert({
        code: code || null, label: f.label.trim(), enabled: f.enabled, discount_type: f.type, discount_value: value, scope: f.scope,
        scope_product_id: f.scope === 'all' ? null : f.product, starts_at: f.starts ? new Date(f.starts).toISOString() : null,
        ends_at: f.ends ? new Date(f.ends).toISOString() : null, max_redemptions: f.max ? Number(f.max) : null,
      });
      if (e) throw new Error(friendlyError(e));
    },
    onSuccess: () => { setF(empty); setError(null); void qc.invalidateQueries({ queryKey: ['admin-promos'] }); },
    onError: (e) => setError((e as Error).message),
  });

  async function toggle(p: Promotion) {
    await db().from('promotions').update({ enabled: !p.enabled }).eq('id', p.id);
    void qc.invalidateQueries({ queryKey: ['admin-promos'] });
  }

  const productOptions = f.scope === 'course' ? products.data?.courses.map((c) => ({ id: c.id as string, name: c.title as string }))
    : products.data?.plans.map((p) => ({ id: p.id as string, name: p.name as string }));

  return (
    <>
      <PageHeader eyebrow="Commerce" title="Promotions">
        Prices are always calculated on the server. One promotion per order: a code replaces any automatic promotion. Changes never affect paid orders.
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Section title="All promotions">
          {promos.isPending ? <LoadingBlock /> : promos.isError ? <ErrorNotice error={promos.error} /> : promos.data.length === 0 ? <EmptyState title="No promotions" /> : (
            <Table caption="Promotions" head={['Promotion', 'Discount', 'Window', 'Used', 'Status']}>
              {promos.data.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2.5"><span className="font-medium">{p.label}</span><span className="block font-mono text-xs text-muted">{p.code ?? 'Automatic'} · {p.scope}</span></td>
                  <td className="px-3 py-2.5 font-mono tabular">{p.discount_type === 'percent' ? `${p.discount_value}%` : formatMinor(p.discount_value)}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">{p.starts_at ? formatDate(p.starts_at) : 'Now'} – {p.ends_at ? formatDate(p.ends_at) : 'No end'}</td>
                  <td className="px-3 py-2.5 font-mono tabular">{p.used}{p.max_redemptions ? ` / ${p.max_redemptions}` : ''}</td>
                  <td className="px-3 py-2.5"><Button size="sm" variant={p.enabled ? 'secondary' : 'ghost'} onClick={() => toggle(p)} aria-pressed={p.enabled}>{p.enabled ? 'Enabled' : 'Disabled'}</Button></td>
                </tr>
              ))}
            </Table>
          )}
        </Section>
        <Section title="New promotion">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <TextField label="Label" value={f.label} required onChange={(e) => setF({ ...f, label: e.target.value })} hint="Shown to the buyer, e.g. Launch week." />
            <TextField label="Code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} hint="Leave empty for an automatic promotion." />
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="percent">Percent</option><option value="fixed">Fixed (PHP)</option></SelectField>
              <TextField label={f.type === 'percent' ? 'Percent off' : 'Pesos off'} value={f.value} inputMode="decimal" required onChange={(e) => setF({ ...f, value: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Applies to" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value, product: '' })}><option value="all">Everything</option><option value="course">One course</option><option value="plan">One plan</option></SelectField>
              {f.scope !== 'all' && (
                <SelectField label="Product" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}>
                  <option value="">Choose…</option>
                  {productOptions?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </SelectField>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Starts" type="datetime-local" value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} />
              <TextField label="Ends" type="datetime-local" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} />
            </div>
            <TextField label="Redemption limit" type="number" min={1} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} hint="Counts paid orders plus checkouts in progress." />
            <Checkbox label="Enable now" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />
            {error && <Notice kind="error">{error}</Notice>}
            <Button type="submit" loading={create.isPending}>Create promotion</Button>
          </form>
        </Section>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ members

interface FoundUser { id: string; email: string; display_name: string; status: 'active' | 'suspended' }

function MemberDetail({ user }: { user: FoundUser }) {
  const qc = useQueryClient();
  const { roles } = useAuth();
  const isOwner = roles.includes('owner');
  const key = ['admin-member', user.id];
  const detail = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [ents, mems, userRoles, courses, plans] = await Promise.all([
        db().from('entitlements').select('id, starts_at, ends_at, revoked_at, reason, source_order_id, courses(title)').eq('user_id', user.id).order('created_at', { ascending: false }),
        db().from('memberships').select('id, starts_at, ends_at, revoked_at, reason, order_id, plans(name)').eq('user_id', user.id).order('starts_at', { ascending: false }),
        db().from('user_roles').select('role').eq('user_id', user.id),
        db().from('courses').select('id, title').order('title'),
        db().from('plans').select('id, name').order('name'),
      ]);
      return {
        ents: (ents.data ?? []) as unknown as { id: string; starts_at: string; ends_at: string | null; revoked_at: string | null; reason: string | null; source_order_id: string | null; courses: { title: string } | null }[],
        mems: (mems.data ?? []) as unknown as { id: string; starts_at: string; ends_at: string; revoked_at: string | null; reason: string | null; order_id: string | null; plans: { name: string } | null }[],
        roles: (userRoles.data ?? []).map((r) => r.role as string),
        courses: (courses.data ?? []) as { id: string; title: string }[],
        plans: (plans.data ?? []) as { id: string; name: string }[],
      };
    },
  });
  const [grant, setGrant] = useState({ kind: 'course', product: '', days: '' });
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const run = async (fn: () => PromiseLike<{ error: unknown }>, ok: string) => {
    const { error } = await fn();
    setMsg(error ? { kind: 'error', text: friendlyError(error) } : { kind: 'success', text: ok });
    void qc.invalidateQueries({ queryKey: key });
  };

  if (detail.isPending) return <LoadingBlock />;
  if (detail.isError) return <ErrorNotice error={detail.error} />;
  const d = detail.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{user.display_name}</p><span className="text-sm text-muted">{user.email}</span>
        <Badge tone={user.status === 'active' ? 'long' : 'short'}>{user.status}</Badge>
        {d.roles.map((r) => <Badge key={r} tone="accent">{r}</Badge>)}
      </div>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      <div>
        <h3 className="mb-2 font-sans text-sm font-semibold">Course access</h3>
        {d.ents.length === 0 ? <p className="text-sm text-muted">None.</p> : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {d.ents.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>{e.courses?.title}<span className="block text-xs text-muted">{e.source_order_id ? 'Purchased' : `Granted: ${e.reason}`} · {formatDate(e.starts_at)}{e.ends_at ? ` – ${formatDate(e.ends_at)}` : ''}</span></span>
                {e.revoked_at ? <Badge tone="short">Revoked</Badge> : <ReasonAction label="Revoke" variant="danger" onConfirm={(r) => run(() => db().rpc('admin_revoke_access', { p_kind: 'entitlement', p_id: e.id, p_reason: r }), 'Access revoked.')} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 font-sans text-sm font-semibold">Memberships</h3>
        {d.mems.length === 0 ? <p className="text-sm text-muted">None.</p> : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {d.mems.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>{m.plans?.name}<span className="block text-xs text-muted">{formatDate(m.starts_at)} – {formatDate(m.ends_at)} · {m.order_id ? 'Paid' : `Granted: ${m.reason}`}</span></span>
                {m.revoked_at ? <Badge tone="short">Revoked</Badge> : <ReasonAction label="Revoke" variant="danger" onConfirm={(r) => run(() => db().rpc('admin_revoke_access', { p_kind: 'membership', p_id: m.id, p_reason: r }), 'Membership revoked.')} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-3" onSubmit={(e: FormEvent) => e.preventDefault()}>
        <p className="font-sans text-sm font-semibold sm:col-span-3">Grant access manually</p>
        <SelectField label="Type" value={grant.kind} onChange={(e) => setGrant({ ...grant, kind: e.target.value, product: '' })}><option value="course">Course</option><option value="plan">Membership</option></SelectField>
        <SelectField label="Product" value={grant.product} onChange={(e) => setGrant({ ...grant, product: e.target.value })}>
          <option value="">Choose…</option>
          {(grant.kind === 'course' ? d.courses.map((c) => ({ id: c.id, name: c.title })) : d.plans.map((p) => ({ id: p.id, name: p.name }))).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </SelectField>
        <TextField label="Days" type="number" min={1} value={grant.days} onChange={(e) => setGrant({ ...grant, days: e.target.value })} hint={grant.kind === 'course' ? 'Empty = no end date' : 'Empty = plan length'} />
        <div className="sm:col-span-3">
          {grant.product && <ReasonAction label="Grant access" variant="primary" onConfirm={(r) => run(() => db().rpc('admin_grant_access', {
            p_user_id: user.id, p_kind: grant.kind, p_product_id: grant.product, p_reason: r, p_days: grant.days ? Number(grant.days) : null,
          }), 'Access granted.')} />}
        </div>
      </form>

      <div className="flex flex-wrap gap-2">
        <ReasonAction label={user.status === 'active' ? 'Suspend account' : 'Reactivate account'} variant={user.status === 'active' ? 'danger' : 'secondary'}
          onConfirm={(r) => run(() => db().rpc('admin_set_user_status', { p_user_id: user.id, p_status: user.status === 'active' ? 'suspended' : 'active', p_reason: r }), 'Status updated. Search again to refresh.')} />
        {isOwner && (d.roles.includes('admin')
          ? <ReasonAction label="Remove admin role" variant="danger" onConfirm={(r) => run(() => db().rpc('owner_set_role', { p_user_id: user.id, p_role: 'admin', p_grant: false, p_reason: r }), 'Admin role removed.')} />
          : <ReasonAction label="Make admin" onConfirm={(r) => run(() => db().rpc('owner_set_role', { p_user_id: user.id, p_role: 'admin', p_grant: true, p_reason: r }), 'Admin role granted. They must set up two-step verification before using the portal.')} />)}
      </div>
    </div>
  );
}

export function AdminMembersPage() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FoundUser | null>(null);
  const search = useMutation({
    mutationFn: async (q: string) => {
      const { data, error } = await db().rpc('admin_find_user', { p_query: q });
      if (error) throw new Error(friendlyError(error));
      return data as FoundUser[];
    },
  });
  return (
    <>
      <PageHeader eyebrow="People" title="Members">Every grant, revocation and status change requires a reason and is written to the audit log.</PageHeader>
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Section title="Find a member">
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim().length >= 3) search.mutate(query.trim()); }}>
            <TextField label="Email or name" value={query} onChange={(e) => setQuery(e.target.value)} hint="At least 3 characters." className="flex-1" />
            <Button type="submit" aria-label="Search" loading={search.isPending}><Search aria-hidden className="size-4" /></Button>
          </form>
          {search.isError && <Notice kind="error" className="mt-3">{(search.error as Error).message}</Notice>}
          <ul className="mt-4 space-y-1">
            {search.data?.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => setSelected(u)} aria-current={selected?.id === u.id}
                  className="flex min-h-11 w-full cursor-pointer flex-col rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2 aria-[current=true]:bg-accent-soft">
                  <span className="font-medium">{u.display_name}</span><span className="text-xs text-muted">{u.email}</span>
                </button>
              </li>
            ))}
            {search.data?.length === 0 && <li className="text-sm text-muted">No matches.</li>}
          </ul>
        </Section>
        <Section title="Member">{selected ? <MemberDetail key={selected.id} user={selected} /> : <p className="text-sm text-muted">Search for and select a member.</p>}</Section>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ moderation

export function AdminModerationPage() {
  const qc = useQueryClient();
  const reports = useQuery({
    queryKey: ['admin-reports'],
    queryFn: async () => {
      const { data, error } = await db().from('reports').select('*').eq('status', 'open').order('created_at').limit(50);
      if (error) throw error;
      const rows = data as { id: string; target_type: 'post' | 'comment' | 'user'; target_id: string; reason: string; created_at: string }[];
      const postIds = rows.filter((r) => r.target_type === 'post').map((r) => r.target_id);
      const commentIds = rows.filter((r) => r.target_type === 'comment').map((r) => r.target_id);
      const [posts, comments] = await Promise.all([
        postIds.length ? db().from('community_posts').select('id, body, moderation_status').in('id', postIds) : Promise.resolve({ data: [] }),
        commentIds.length ? db().from('comments').select('id, body, moderation_status').in('id', commentIds) : Promise.resolve({ data: [] }),
      ]);
      const bodies = new Map<string, { body: string; moderation_status: string }>();
      [...(posts.data ?? []), ...(comments.data ?? [])].forEach((x: any) => bodies.set(x.id, x));
      return rows.map((r) => ({ ...r, target: bodies.get(r.target_id) }));
    },
  });
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (fn: () => PromiseLike<{ error: unknown }>) => {
    const { error } = await fn();
    setMsg(error ? friendlyError(error) : null);
    void qc.invalidateQueries({ queryKey: ['admin-reports'] });
  };
  return (
    <>
      <PageHeader eyebrow="Community" title="Moderation">Hidden content stays visible to its author with a notice. Removed content cannot be edited.</PageHeader>
      {msg && <Notice kind="error" className="mb-4">{msg}</Notice>}
      {reports.isPending ? <LoadingBlock /> : reports.isError ? <ErrorNotice error={reports.error} /> : reports.data.length === 0 ? (
        <EmptyState title="No open reports">Reports from members appear here.</EmptyState>
      ) : (
        <div className="space-y-3">
          {reports.data.map((r) => (
            <Card key={r.id} className="space-y-3 p-5">
              <p className="text-sm text-muted">{r.target_type} reported {formatDateTime(r.created_at)}</p>
              <p className="text-sm"><span className="font-semibold">Reason:</span> {r.reason}</p>
              {r.target && <blockquote className="whitespace-pre-line break-words rounded-lg bg-surface-2 p-3 text-sm">{r.target.body}</blockquote>}
              <div className="flex flex-wrap gap-2">
                {r.target_type !== 'user' && (
                  <>
                    <ReasonAction label="Hide" onConfirm={(reason) => act(() => db().rpc('admin_moderate', { p_target_type: r.target_type, p_target_id: r.target_id, p_status: 'hidden', p_reason: reason }))} />
                    <ReasonAction label="Remove" variant="danger" onConfirm={(reason) => act(() => db().rpc('admin_moderate', { p_target_type: r.target_type, p_target_id: r.target_id, p_status: 'removed', p_reason: reason }))} />
                  </>
                )}
                <Button size="sm" variant="ghost" onClick={() => act(async () => {
                  const { data: me } = await db().auth.getUser();
                  return db().from('reports').update({ status: 'dismissed', resolved_by: me.user?.id }).eq('id', r.id);
                })}>Dismiss</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ revenue

export function AdminRevenuePage() {
  const [days, setDays] = useState(30);
  const revenue = useQuery({
    queryKey: ['admin-revenue', days],
    queryFn: async () => {
      const to = new Date();
      const { data, error } = await db().rpc('admin_revenue_summary', { p_from: new Date(to.getTime() - days * DAY).toISOString(), p_to: to.toISOString() });
      if (error) throw error;
      return (data as { day: string; paid_orders: number; gross_minor: number; discount_minor: number }[]).map((r) => ({ ...r, gross_minor: Number(r.gross_minor), discount_minor: Number(r.discount_minor), paid_orders: Number(r.paid_orders) }));
    },
  });
  const max = Math.max(1, ...(revenue.data ?? []).map((r) => r.gross_minor));
  const total = (revenue.data ?? []).reduce((s, r) => s + r.gross_minor, 0);
  return (
    <>
      <PageHeader eyebrow="Commerce" title="Revenue" actions={
        <SelectField label="Period" value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
        </SelectField>
      }>Verified paid orders only, by Manila calendar day. Refunded and disputed orders are excluded. Bank and gateway fees are not deducted.</PageHeader>
      {revenue.isPending ? <LoadingBlock /> : revenue.isError ? <ErrorNotice error={revenue.error} /> : revenue.data.length === 0 ? (
        <EmptyState title="No paid orders in this period" />
      ) : (
        <Section title={`Total ${formatMinor(total)}`}>
          <Table caption="Revenue by day" head={['Day', 'Orders', 'Gross', 'Discounts', '']}>
            {revenue.data.map((r) => (
              <tr key={r.day}>
                <td className="whitespace-nowrap px-3 py-2">{formatDate(`${r.day}T00:00:00+08:00`)}</td>
                <td className="px-3 py-2 font-mono tabular">{r.paid_orders}</td>
                <td className="px-3 py-2 font-mono tabular">{formatMinor(r.gross_minor)}</td>
                <td className="px-3 py-2 font-mono tabular text-muted">{formatMinor(r.discount_minor)}</td>
                <td className="w-1/3 px-3 py-2" aria-hidden><div className="motion-fill h-2 rounded-full bg-accent" style={{ width: `${(r.gross_minor / max) * 100}%` }} /></td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </>
  );
}

// ------------------------------------------------------------------ audit + settings

export function AdminAuditPage() {
  const [page, setPage] = useState(0);
  const PAGE = 50;
  const logs = useQuery({
    queryKey: ['admin-audit', page],
    queryFn: async () => {
      const { data, error } = await db().from('audit_logs').select('*').order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw error;
      return data as { id: number; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; changes: Record<string, unknown>; reason: string | null; created_at: string }[];
    },
  });
  return (
    <>
      <PageHeader eyebrow="Security" title="Audit log">Written by the database on every change to content, access, roles, prices and settings. Read-only.</PageHeader>
      {logs.isPending ? <LoadingBlock /> : logs.isError ? <ErrorNotice error={logs.error} /> : (
        <Section title={`Entries ${page * PAGE + 1}–${page * PAGE + logs.data.length}`} actions={
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Newer</Button>
            <Button size="sm" variant="secondary" disabled={logs.data.length < PAGE} onClick={() => setPage((p) => p + 1)}>Older</Button>
          </div>
        }>
          <Table caption="Audit entries" head={['When', 'Action', 'Entity', 'Actor', 'Reason / changes']}>
            {logs.data.map((l) => (
              <tr key={l.id} className="align-top">
                <td className="whitespace-nowrap px-3 py-2 text-xs">{formatDateTime(l.created_at)}</td>
                <td className="px-3 py-2"><Badge>{l.action}</Badge></td>
                <td className="px-3 py-2 font-mono text-xs">{l.entity_type}<span className="block text-muted">{l.entity_id?.slice(0, 18)}</span></td>
                <td className="px-3 py-2 font-mono text-xs">{l.actor_id ? l.actor_id.slice(0, 8) : 'system'}</td>
                <td className="max-w-md px-3 py-2 text-xs">{l.reason && <p className="mb-1 font-medium">{l.reason}</p>}<code className="line-clamp-3 break-all text-muted">{JSON.stringify(l.changes)}</code></td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </>
  );
}

export function AdminSettingsPage() {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: ['admin-settings'],
    queryFn: async () => {
      const { data, error } = await db().from('settings').select('*').order('key');
      if (error) throw error;
      return data as { key: string; value: unknown; description: string; updated_at: string }[];
    },
  });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  async function save(key: string, current: unknown) {
    const raw = drafts[key];
    if (raw === undefined) return;
    let value: unknown;
    if (typeof current === 'boolean') value = raw === 'true';
    else if (typeof current === 'number') { value = Number(raw); if (!Number.isInteger(value) || (value as number) < 0) return setMsg({ kind: 'error', text: 'Use a whole number of 0 or more.' }); }
    else value = raw;
    const { error } = await db().from('settings').update({ value }).eq('key', key);
    setMsg(error ? { kind: 'error', text: friendlyError(error) } : { kind: 'success', text: `Saved ${key}.` });
    void qc.invalidateQueries({ queryKey: ['admin-settings'] });
  }
  return (
    <>
      <PageHeader eyebrow="Configuration" title="Settings">Changes apply going forward. A published trade keeps the window it was published with.</PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}
      {settings.isPending ? <LoadingBlock /> : settings.isError ? <ErrorNotice error={settings.error} /> : (
        <div className="space-y-3">
          {settings.data.map((s) => (
            <Card key={s.key} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-xl">
                <p className="font-mono text-sm font-semibold">{s.key}</p>
                <p className="text-sm text-muted">{s.description}</p>
              </div>
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save(s.key, s.value); }}>
                {typeof s.value === 'boolean' ? (
                  <SelectField label="Value" value={drafts[s.key] ?? String(s.value)} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}>
                    <option value="true">On</option><option value="false">Off</option>
                  </SelectField>
                ) : (
                  <TextField label="Value" value={drafts[s.key] ?? String(s.value)} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} className="w-32" />
                )}
                <Button type="submit" size="md" variant="secondary">Save</Button>
              </form>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
