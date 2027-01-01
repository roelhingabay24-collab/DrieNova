import { formatDate, formatDateTime } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { Checkbox } from '@/components/ui/field';
import { Badge, Card, ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { ListPages, readPage } from '@/components/ui/pages';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { useMemberships } from '@/features/learning/queries';

const categories = { payments: 'Payment decisions', membership: 'Membership expiry', replies: 'Comment replies' };
// The member community is switched off (owner, 2026-12-19): its preference is kept and saved, but not offered.
const shown: (keyof typeof categories)[] = ['payments', 'membership'];
type Preferences = Record<keyof typeof categories, boolean>;
const defaults: Preferences = { payments: false, membership: false, replies: false };
const events = { payment_approved: 'Payment approved', payment_rejected: 'Payment needs new proof', payment_refunded: 'Payment refunded', comment_reply: 'Reply to your comment',
  mentorship_accepted: 'Your mentorship request was accepted', mentorship_declined: 'Your mentorship request was declined', mentorship_changed: 'Your mentorship session has a new time', mentorship_cancelled: 'Your mentorship session was cancelled' };
const INBOX_SIZE = 25;
type Item = { id: string; created_at: string; read_at: string | null; type: keyof typeof events; payload: { order_id?: string; post_id?: string } };

export function MemberNotifications() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const membership = useMemberships();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Preferences | null>(null);
  const preferences = useQuery({
    queryKey: ['notification-preferences', userId],
    enabled: open && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db().from('notification_preferences').select('payments,membership,replies')
        .eq('user_id', userId!).maybeSingle();
      if (error) throw error;
      return (data as Preferences | null) ?? defaults;
    },
  });
  const current = preferences.data;
  const chosen = draft ?? current ?? defaults;
  const types = [
    ...(current?.payments ? ['payment_approved', 'payment_rejected', 'payment_refunded', 'mentorship_accepted', 'mentorship_declined', 'mentorship_changed', 'mentorship_cancelled'] : []),
    ...(current?.replies ? ['comment_reply'] : []),
  ];
  const [page, setPage] = useState(0);
  const inbox = useQuery({
    queryKey: ['payment-notices', userId, types, page],
    enabled: open && Boolean(userId) && types.length > 0,
    queryFn: async () => {
      return readPage<Item>(await db().from('notifications').select('id,type,payload,read_at,created_at', { count: 'exact' })
        .eq('user_id', userId!).in('type', types).order('created_at', { ascending: false }).order('id').range(page * INBOX_SIZE, (page + 1) * INBOX_SIZE));
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await db().from('notification_preferences').upsert(chosen, { onConflict: 'user_id', defaultToNull: false });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.setQueryData(['notification-preferences', userId], chosen);
      setDraft(null);
      toast.success('Notification preferences saved');
    },
  });
  const read = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId!).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['payment-notices', userId] }),
  });
  const ends = membership.data?.summary.state === 'ending_soon' ? membership.data.summary.activeUntil : null;
  return (
    <section aria-labelledby="notifications">
      <h2 id="notifications" className="mb-3 text-lg font-semibold">Notifications</h2>
      <Card>
      <div className="grid gap-x-6 gap-y-1.5 px-4 py-3.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-center">
        <span className="font-medium text-ink">Updates</span>
        <span className="text-muted">Payment decisions and membership expiry.</span>
        <button type="button" aria-expanded={open} aria-controls="notification-settings" onClick={() => setOpen(!open)}
          className="w-fit cursor-pointer text-sm font-medium text-accent-text underline-offset-4 hover:underline sm:justify-self-end">{open ? 'Hide' : 'Manage'}</button>
      </div>
      {open && <div id="notification-settings" className="border-t border-line px-4 py-4">{
        preferences.isPending ? <LoadingBlock /> : preferences.isError ? <ErrorNotice error={preferences.error} onRetry={() => void preferences.refetch()} /> :
          <div className="space-y-4">
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (draft && !save.isPending) save.mutate(); }}>
              <fieldset className="grid gap-2" disabled={save.isPending}>
                <legend className="mb-2 text-sm font-semibold">Show these updates in my account</legend>
                {shown.map((key) => <Checkbox key={key} label={categories[key]} checked={chosen[key]}
                  onChange={(event) => setDraft({ ...chosen, [key]: event.target.checked })} />)}
              </fieldset>
              {save.isError && <ErrorNotice error={save.error} />}
              {save.isSuccess && !draft && <p role="status" className="text-sm text-long">Preferences saved.</p>}
              <Button size="sm" type="submit" variant="secondary" disabled={!draft} loading={save.isPending}>Save preferences</Button>
            </form>
            {current?.membership && ends && <Notice kind="info">Your membership ends {formatDate(ends)}. <Link to="/membership" className="font-semibold underline">Review renewal options</Link></Notice>}
            {types.length > 0 && <section aria-label="Recent notifications" className="border-t border-line pt-3">
              <h3 className="text-sm font-semibold">Recent updates</h3>
              {read.isError && <ErrorNotice error={read.error} />}
              {inbox.isPending ? <LoadingBlock /> : inbox.isError ? <ErrorNotice error={inbox.error} onRetry={() => void inbox.refetch()} />
                : !inbox.data.length && !page ? <p className="mt-2 text-sm text-muted">You’re caught up.</p> : <><ul className="divide-y divide-line">
                  {inbox.data.slice(0, INBOX_SIZE).map((item) => {
                    const target = item.type.startsWith('mentorship_') ? '/mentorship' : item.payload.order_id ? `/checkout/${encodeURIComponent(item.payload.order_id)}` : '/dashboard';
                    return <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <div><Link to={target} className="font-medium text-accent-text hover:underline">{events[item.type]}</Link><p className="text-xs text-muted">{formatDateTime(item.created_at)}</p></div>
                      {!item.read_at && <div className="flex items-center gap-1"><Badge tone="accent">New</Badge><Button size="sm" variant="ghost" disabled={read.isPending} onClick={() => read.mutate(item.id)}>Mark read</Button></div>}
                    </li>;
                  })}
                </ul>
                <ListPages label="Notification pages" noun="updates" page={page} hasNext={inbox.data.length > INBOX_SIZE} total={inbox.data.total} size={INBOX_SIZE} onPage={setPage} /></>}
            </section>}
          </div>}
      </div>}
      </Card>
    </section>
  );
}
