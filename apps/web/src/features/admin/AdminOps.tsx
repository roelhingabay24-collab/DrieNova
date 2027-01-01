import { formatDate, formatDateTime, formatMinor, parsePesoToMinor, validatePromoCode } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Flag, Landmark, MailPlus, Plus, Search } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Checkbox, SelectField, TextField } from '@/components/ui/field';
import { FilterGroup } from '@/components/ui/filter-group';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { db, friendlyError } from '@/lib/supabase';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, ReasonAction, Section, Table } from './shared';

const DAY = 86_400_000;

// ------------------------------------------------------------------ overview

export function AdminOverviewPage() {
  const stats = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const { data, error } = await db().rpc('admin_work_queue');
      if (error || !data) throw new Error('Work queue figures could not be loaded.');
      return data as Partial<Record<'reviews' | 'requests' | 'reports' | 'pending_orders' | 'courses' | 'trades' | 'revenue' | 'orders', number>>;
    },
  });
  const metrics = stats.isError ? undefined : stats.data;
  const queue = [
      { label: 'Payments to review', value: metrics?.reviews, to: '/admin/payments?status=submitted', icon: Landmark },
      { label: 'Invitation requests', value: metrics?.requests, to: '/admin/invitations?view=requests', icon: MailPlus },
      { label: 'Open reports', value: metrics?.reports, to: '/admin/moderation', icon: Flag },
  ];
  const activity: { label: string; value: ReactNode; to: string; note?: string }[] = [
      { label: 'Paid revenue, last 30 days', value: metrics?.revenue != null ? formatMinor(metrics.revenue) : undefined, to: '/admin/revenue', note: metrics?.orders != null ? `${metrics.orders} paid orders` : undefined },
      { label: 'Pending orders', value: metrics?.pending_orders, to: '/admin/payments?status=pending' },
      { label: 'Published courses', value: metrics?.courses, to: '/admin/courses' },
      { label: 'Posts in the member feed', value: metrics?.trades, to: '/admin/trades' },
  ];
  return (
    <>
      <PageHeader eyebrow="Admin" title="Overview" />
      {stats.isPending ? <LoadingBlock /> : <div className="space-y-8">
        {stats.isError && <ErrorNotice error={stats.error} onRetry={() => void stats.refetch()} />}
        <section aria-label="Work queue">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">Work queue</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {queue.map(({ label, value, to, icon: Icon }) => {
              const waiting = typeof value === 'number' && value > 0;
              return (
                <li key={label}>
                  <Link to={to} className="group flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/50 sm:gap-4">
                    <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-lg', waiting ? 'bg-warn-soft text-warn' : 'bg-surface-2 text-muted')}><Icon className="size-4.5" /></span>
                    <span className="min-w-0 flex-1 text-[15px] font-medium">{label}</span>
                    <span className={cn('tabular-nums', waiting ? 'text-lg font-semibold text-warn' : 'text-sm text-muted')}>{value === 0 ? <><span className="sr-only">0, </span>All done</> : value ?? 'Unavailable'}</span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-colors group-hover:text-ink" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <section aria-label="Activity">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">Activity</h2>
          {/* One strip split by hairlines; the 1px gaps show the line colour behind the cells. */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line xl:grid-cols-4">
            {activity.map((item) => (
              <Link key={item.label} to={item.to} className="min-w-0 bg-surface p-4 transition-colors hover:bg-surface-2 sm:p-5">
                <p className="text-sm text-muted">{item.label}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums sm:text-2xl">{item.value ?? 'Unavailable'}</p>
                {item.note && <p className="mt-1 text-[13px] text-muted">{item.note}</p>}
              </Link>
            ))}
          </div>
        </section>
      </div>}
    </>
  );
}

// ------------------------------------------------------------------ promotions

interface Promotion {
  id: string; code: string | null; label: string; enabled: boolean; discount_type: 'fixed' | 'percent'; discount_value: number;
  scope: 'all' | 'course' | 'plan'; scope_product_id: string | null; starts_at: string | null; ends_at: string | null; max_redemptions: number | null;
}

const SCOPE = { all: 'everything', course: 'one course', plan: 'one plan' } as const;

export function AdminPromotionsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const [creating, setCreating] = useState(false);
  const empty = { code: '', label: '', type: 'percent', value: '', scope: 'all', product: '', starts: '', ends: '', max: '', enabled: false };
  const [f, setF] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const promos = useQuery({
    queryKey: ['admin-promos', page, size],
    queryFn: async () => {
      const p = await db().from('promotions').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(page * size, (page + 1) * size);
      const rows = readPage<Promotion>(p);
      const visible = rows.slice(0, size);
      const ids = visible.map((row) => row.id);
      const counts = new Map<string, number>();
      if (ids.length) {
        const used = await db().rpc('admin_promotion_usage', { p_ids: ids });
        if (used.error) throw used.error;
        (used.data as { promotion_id: string; used: number }[]).forEach((row) => counts.set(row.promotion_id, row.used));
      }
      return { rows: visible.map((row) => ({ ...row, used: counts.get(row.id) ?? 0 })), hasNext: rows.length > size, total: rows.total };
    },
  });
  const products = useQuery({
    queryKey: ['admin-products', f.scope],
    enabled: creating && f.scope !== 'all',
    queryFn: async () => {
      if (f.scope === 'course') {
        const { data, error } = await db().from('courses').select('id,title').order('title');
        if (error) throw error;
        return data.map((row) => ({ id: row.id as string, name: row.title as string }));
      }
      const { data, error } = await db().from('plans').select('id,name').order('name');
      if (error) throw error;
      return data as { id: string; name: string }[];
    },
  });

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
    onSuccess: () => { setCreating(false); setPage(0); void qc.invalidateQueries({ queryKey: ['admin-promos'] }); },
    onError: (e) => setError((e as Error).message),
  });

  async function toggle(p: Promotion) {
    const { error } = await db().from('promotions').update({ enabled: !p.enabled }).eq('id', p.id).select('id').single();
    if (error) { setToggleError(friendlyError(new Error(error.message))); return; }
    setToggleError(null);
    void qc.invalidateQueries({ queryKey: ['admin-promos'] });
  }

  return (
    <>
      <PageHeader eyebrow="Commerce" title="Promotions" actions={<Button size="sm" onClick={() => { setF(empty); setError(null); setCreating(true); }}><Plus aria-hidden className="size-4" />New promotion</Button>}>
        Prices are always calculated on the server. One promotion per order: a code replaces any automatic promotion. Changes never affect paid orders.
      </PageHeader>
        {toggleError && <Notice kind="error" className="mb-4">{toggleError}</Notice>}
        <Section title="All promotions">
          {promos.isPending ? <LoadingBlock /> : promos.isError ? <ErrorNotice error={promos.error} /> : promos.data.rows.length === 0 ? <EmptyState title="No promotions" /> : (
            <Table caption="Promotions" head={['Promotion', 'Discount', 'Window', 'Used', 'Status']}>
              {promos.data.rows.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2.5"><span className="font-medium">{p.label}</span><span className="block font-mono text-xs text-muted">{p.code ?? 'Automatic'} · {SCOPE[p.scope]}</span></td>
                  <td className="px-3 py-2.5 tabular">{p.discount_type === 'percent' ? `${p.discount_value}%` : formatMinor(p.discount_value)}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">{p.starts_at ? formatDate(p.starts_at) : 'Now'} – {p.ends_at ? formatDate(p.ends_at) : 'No end'}</td>
                  <td className="px-3 py-2.5 tabular">{p.used}{p.max_redemptions ? ` / ${p.max_redemptions}` : ''}</td>
                  <td className="px-3 py-2.5"><Button size="sm" variant={p.enabled ? 'secondary' : 'ghost'} onClick={() => toggle(p)} aria-pressed={p.enabled}>{p.enabled ? 'Enabled' : 'Disabled'}</Button></td>
                </tr>
              ))}
            </Table>
          )}
          {promos.data && <ListPages page={page} hasNext={promos.data.hasNext} total={promos.data.total} size={size} noun="promotions" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
        </Section>
        {creating && <EditorDialog title="New promotion" onDismiss={() => setCreating(false)} busy={create.isPending}>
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
                <SelectField label="Product" value={f.product} disabled={products.isPending} error={products.isError ? 'Products could not be loaded.' : null} onChange={(e) => setF({ ...f, product: e.target.value })}>
                  <option value="">{products.isPending ? 'Loading…' : 'Choose…'}</option>
                  {products.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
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
        </EditorDialog>}
    </>
  );
}

// ------------------------------------------------------------------ members

/** `invited` is false while the account has not entered an invitation code yet; until then it can open nothing. */
interface FoundUser { id: string; email: string; display_name: string; status: 'active' | 'suspended'; invited?: boolean }

const waitingForCode = (u: FoundUser) => u.invited === false;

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
        <Badge className="capitalize" tone={user.status === 'active' ? 'long' : 'short'}>{user.status}</Badge>
        {waitingForCode(user) && <Badge tone="warn">Waiting for invitation code</Badge>}
        {d.roles.map((r) => <Badge key={r} tone="accent" className="capitalize">{r}</Badge>)}
      </div>
      {waitingForCode(user) && (
        <Notice kind="warn" title="This account has not entered an invitation code">
          It was created without one and cannot open courses, videos or checkout until it redeems a code. Access you grant here is kept and starts working once it does.
        </Notice>
      )}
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
      <PageHeader eyebrow="People" title="Members">People appear here after they first sign in with Google. Every grant, revocation and status change requires a reason and is written to the audit log.</PageHeader>
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Section title="Find a member">
          <form onSubmit={(e) => { e.preventDefault(); if (query.trim().length >= 3) search.mutate(query.trim()); }}>
            <TextField label="Email or name" value={query} onChange={(e) => setQuery(e.target.value)} hint="At least 3 characters."
              trailing={<Button type="submit" size="sm" variant="ghost" aria-label="Search" loading={search.isPending}>{!search.isPending && <Search aria-hidden className="size-4" />}</Button>} />
          </form>
          {search.isError && <Notice kind="error" className="mt-3">{(search.error as Error).message}</Notice>}
          <ul className="mt-4 space-y-1">
            {search.data?.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => setSelected(u)} aria-current={selected?.id === u.id}
                  className="flex min-h-11 w-full cursor-pointer flex-col rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2 aria-[current=true]:bg-accent-soft">
                  <span className="font-medium">{u.display_name}</span><span className="text-xs text-muted">{u.email}</span>
                  {waitingForCode(u) && <span className="text-xs text-warn">Waiting for invitation code</span>}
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
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const reports = useQuery({
    queryKey: ['admin-reports', page, size],
    queryFn: async () => {
      const found = readPage<{ id: string; target_type: 'post' | 'comment' | 'user'; target_id: string; reason: string; created_at: string }>(
        await db().from('reports').select('*', { count: 'exact' }).eq('status', 'open').order('created_at').order('id').range(page * size, (page + 1) * size));
      const rows = found.slice(0, size);
      const postIds = rows.filter((r) => r.target_type === 'post').map((r) => r.target_id);
      const commentIds = rows.filter((r) => r.target_type === 'comment').map((r) => r.target_id);
      const [posts, comments] = await Promise.all([
        postIds.length ? db().from('community_posts').select('id, body, moderation_status').in('id', postIds) : Promise.resolve({ data: [] }),
        commentIds.length ? db().from('comments').select('id, body, moderation_status').in('id', commentIds) : Promise.resolve({ data: [] }),
      ]);
      const bodies = new Map<string, { body: string; moderation_status: string }>();
      [...(posts.data ?? []), ...(comments.data ?? [])].forEach((x: any) => bodies.set(x.id, x));
      return { rows: rows.map((r) => ({ ...r, target: bodies.get(r.target_id) })), hasNext: found.length > size, total: found.total };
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
      {reports.isPending ? <LoadingBlock /> : reports.isError ? <ErrorNotice error={reports.error} /> : reports.data.rows.length === 0 ? (
        <EmptyState title={page ? 'No open reports on this page' : 'No open reports'}>{!page && 'Reports from members appear here.'}</EmptyState>
      ) : (
        <div className="space-y-3">
          {reports.data.rows.map((r) => (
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
      {reports.data && <ListPages page={page} hasNext={reports.data.hasNext} onPage={setPage} total={reports.data.total} size={size} noun="reports" sizes={ADMIN_PAGE_SIZES} onSize={setSize} />}
    </>
  );
}

// ------------------------------------------------------------------ revenue

type Period = '7' | '30' | '90';
const PERIODS = [{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }] as const;

export function AdminRevenuePage() {
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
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
  const orders = (revenue.data ?? []).reduce((s, r) => s + r.paid_orders, 0);
  const discounts = (revenue.data ?? []).reduce((s, r) => s + r.discount_minor, 0);
  return (
    <>
      <PageHeader eyebrow="Commerce" title="Revenue">Verified paid orders only, by Manila calendar day. Refunded and disputed orders are excluded. Bank and gateway fees are not deducted.</PageHeader>
      <FilterGroup label="Period" className="mb-4" options={PERIODS} value={String(days) as Period} onChange={(next) => { setPage(0); setDays(Number(next)); }} />
      {revenue.isPending ? <LoadingBlock /> : revenue.isError ? <ErrorNotice error={revenue.error} /> : revenue.data.length === 0 ? (
        <EmptyState title="No paid orders in this period" />
      ) : (
        <>
        <dl className="mb-4 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line">
          {[['Total', formatMinor(total)], ['Paid orders', String(orders)], ['Discounts given', formatMinor(discounts)]].map(([label, value]) => (
            <div key={label} className="min-w-0 bg-surface p-3.5 sm:p-5"><dt className="text-[13px] text-muted sm:text-sm">{label}</dt><dd className="mt-1.5 text-base font-semibold tabular-nums wrap-anywhere sm:text-2xl">{value}</dd></div>
          ))}
        </dl>
        <Section title="By day">
          <Table caption="Revenue by day" head={['Day', 'Orders', 'Gross', 'Discounts', '']}>
            {revenue.data.slice(page * size, (page + 1) * size).map((r) => (
              <tr key={r.day}>
                <td className="whitespace-nowrap px-3 py-2">{formatDate(`${r.day}T00:00:00+08:00`)}</td>
                <td className="px-3 py-2 tabular">{r.paid_orders}</td>
                <td className="px-3 py-2 tabular">{formatMinor(r.gross_minor)}</td>
                <td className="px-3 py-2 tabular text-muted">{formatMinor(r.discount_minor)}</td>
                <td className="w-1/3 px-3 py-2 max-sm:hidden" aria-hidden><div className="motion-fill h-2 rounded-full bg-accent" style={{ width: `${(r.gross_minor / max) * 100}%` }} /></td>
              </tr>
            ))}
          </Table>
          <ListPages page={page} hasNext={(page + 1) * size < revenue.data.length} total={revenue.data.length} size={size} noun="days" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />
        </Section>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ audit + settings

const auditActions: Record<string, string> = { insert: 'Created', update: 'Updated', delete: 'Deleted', grant_role: 'Granted role' };

function auditValue(field: string, value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'object' && 'from' in value && 'to' in value) {
    return `${auditValue(field, value.from)} → ${auditValue(field, value.to)}`;
  }
  if (typeof value === 'number' && field.endsWith('_minor')) return formatMinor(value);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  const [filterError, setFilterError] = useState('');
  const rawPage = Number(params.get('page') ?? 0);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  const actor = params.get('actor') ?? '';
  const record = params.get('record')?.slice(0, 100) ?? '';
  const action = params.get('action')?.slice(0, 80) ?? '';
  const date = params.get('date') ?? '';
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const dayStart = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00+08:00`) : NaN;
  const hasFilter = Boolean(actor || record || action || date);
  const PAGE = 50;
  function changePage(next: number) {
    const query = new URLSearchParams(params);
    if (next > 0) query.set('page', String(next));
    else query.delete('page');
    setParams(query);
  }
  const logs = useQuery({
    queryKey: ['admin-audit', page, actor, record, action, date],
    queryFn: async () => {
      if ((actor && actor !== 'system' && !uuid.test(actor)) || (date && !Number.isFinite(dayStart))) {
        throw new Error('Use a valid date and enter an actor ID or System.');
      }
      let query = db().from('audit_logs').select('id,actor_id,action,entity_type,entity_id,changes,reason,created_at')
        .order('id', { ascending: false }).range(page * PAGE, (page + 1) * PAGE);
      if (actor === 'system') query = query.is('actor_id', null);
      else if (actor) query = query.eq('actor_id', actor);
      if (record) query = query.eq('entity_id', record);
      if (action) query = query.eq('action', action);
      if (date) query = query.gte('created_at', new Date(dayStart).toISOString()).lt('created_at', new Date(dayStart + DAY).toISOString());
      const { data, error } = await query;
      if (error) throw error;
      return data as { id: number; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; changes: Record<string, unknown>; reason: string | null; created_at: string }[];
    },
  });
  const visible = logs.data?.slice(0, PAGE) ?? [];
  return (
    <>
      <PageHeader eyebrow="Security" title="Audit log">Review recorded changes to content, access, pricing and settings.</PageHeader>
      <form key={`${actor}/${record}/${action}/${date}`} className="mb-4 grid items-end gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]" onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams();
        for (const [name, value] of new FormData(event.currentTarget)) {
          const input = String(value).trim();
          if (input) next.set(name, name === 'record' ? input : input.toLowerCase());
        }
        const staff = next.get('actor');
        if (staff && staff !== 'system' && !uuid.test(staff)) {
          setFilterError('Enter a full actor ID, or enter System.');
          return;
        }
        setFilterError('');
        setParams(next);
      }}>
        <TextField label="Date (PHT)" name="date" type="date" defaultValue={date} />
        <TextField label="Actor" name="actor" placeholder="Actor ID or System" defaultValue={actor} maxLength={36} />
        <TextField label="Action" name="action" placeholder="e.g. update" defaultValue={action} maxLength={80} />
        <TextField label="Record ID" name="record" defaultValue={record} maxLength={100} />
        <div className="flex gap-2"><Button type="submit" variant="secondary">Filter</Button>{hasFilter && <Button variant="ghost" onClick={() => { setParams({}); setFilterError(''); }}>Clear</Button>}</div>
        {filterError && <div className="col-span-full"><Notice kind="error">{filterError}</Notice></div>}
      </form>
      {logs.isPending ? <LoadingBlock /> : logs.isError ? <ErrorNotice error={logs.error} onRetry={() => void logs.refetch()} /> : (
        <Section title={visible.length ? `Entries ${page * PAGE + 1}–${page * PAGE + visible.length}` : hasFilter ? 'No matching entries' : 'No entries on this page'} actions={
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => changePage(page - 1)}>Newer</Button>
            <Button size="sm" variant="secondary" disabled={logs.data.length <= PAGE} onClick={() => changePage(page + 1)}>Older</Button>
          </div>
        }>
          <ul aria-label="Audit entries" className="divide-y divide-line border-t border-line">
            {visible.map((l) => (
              <li key={l.id}>
                <details className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-3.5 hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 font-semibold capitalize">{l.entity_type.replaceAll('_', ' ')} <Badge>{auditActions[l.action] ?? l.action}</Badge></span>
                      <time dateTime={l.created_at} className="mt-1 block text-sm text-muted">{formatDateTime(l.created_at)} · {l.actor_id?.slice(0, 8) ?? 'System'}</time>
                    </span>
                    <span className="col-start-1 row-start-2 min-w-0 text-sm wrap-break-word text-muted sm:col-start-2 sm:row-start-1">{l.reason}</span>
                    <ChevronDown aria-hidden className="col-start-2 row-start-1 size-4 text-muted group-open:rotate-180 sm:col-start-3" />
                  </summary>
                  <dl className="mb-3 grid gap-x-4 gap-y-2 rounded-lg bg-surface-2 px-3 py-3 text-sm wrap-break-word sm:grid-cols-[minmax(8rem,auto)_1fr]">
                    {l.entity_id && <><dt className="text-muted">Record ID</dt><dd className="m-0">{l.entity_id}</dd></>}
                    <dt className="text-muted">Actor</dt><dd className="m-0">{l.actor_id ?? 'System'}</dd>
                    {Object.entries(l.changes).map(([field, value]) => (
                      <div key={field} className="contents">
                        <dt className="text-muted capitalize">{field.replaceAll('_', ' ')}</dt>
                        <dd className="m-0">{l.entity_type === 'invitations' && field === 'code' ? 'Redacted' : auditValue(field, value)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

/** `mentorship_for_members` reads "Mentorship for members". The key stays visible, because the audit log uses it. */
const settingName = (key: string) => (key.charAt(0).toUpperCase() + key.slice(1)).replaceAll('_', ' ').replace(/\bmfa\b/i, 'MFA');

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
    setMsg(error ? { kind: 'error', text: friendlyError(error) } : { kind: 'success', text: `Saved: ${settingName(key)}.` });
    void qc.invalidateQueries({ queryKey: ['admin-settings'] });
  }
  return (
    <>
      <PageHeader eyebrow="Configuration" title="Settings">Changes apply going forward. A published trade keeps the window it was published with.</PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}
      {settings.isPending ? <LoadingBlock /> : settings.isError ? <ErrorNotice error={settings.error} /> : (
        <Card><ul className="divide-y divide-line">
          {settings.data.map((s) => (
            <li key={s.key} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5">
              <div className="max-w-xl min-w-0">
                <p className="text-[15px] font-semibold">{settingName(s.key)}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-muted">{s.description}</p>
                <p className="mt-1 font-mono text-xs text-muted wrap-anywhere">{s.key}</p>
              </div>
              <form aria-label={settingName(s.key)} className="flex shrink-0 items-end gap-2 [&_label]:sr-only" onSubmit={(e) => { e.preventDefault(); void save(s.key, s.value); }}>
                {typeof s.value === 'boolean' ? (
                  <SelectField label="Value" value={drafts[s.key] ?? String(s.value)} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}>
                    <option value="true">On</option><option value="false">Off</option>
                  </SelectField>
                ) : (
                  <TextField label="Value" value={drafts[s.key] ?? String(s.value)} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} className="w-32 max-sm:flex-1" />
                )}
                <Button type="submit" size="md" variant="secondary" disabled={drafts[s.key] === undefined || drafts[s.key] === String(s.value)}>Save</Button>
              </form>
            </li>
          ))}
        </ul></Card>
      )}
    </>
  );
}
