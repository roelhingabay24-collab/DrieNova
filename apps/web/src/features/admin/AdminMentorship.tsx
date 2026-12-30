import { formatDateTime, formatLength, formatPrice, formatTimeRange, isoToManila, manilaToIso, parsePesoToMinor } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { TextArea, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { mentorshipError } from '@/features/mentorship/errors';
import { mentorshipRpc, SESSION_PAGE, useMentorshipAction } from '@/features/mentorship/queries';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { EditorDialog, ListPages, ReasonAction, Section } from './shared';

interface AdminSession {
  id: string; topic: string; description: string; price_minor: number; starts_at: string; ends_at: string; seats: number;
  status: 'open' | 'cancelled'; cancel_reason: string | null; meeting_url: string | null; seats_taken: number; paid: number; to_check: number;
}
interface AdminRequest { id: string; user_id: string; topic: string; starts_at: string; note: string; name: string }

/** Free Google Meet calls with three or more people end after about an hour. */
const FREE_MEET_MINUTES = 60;

function SessionEditor({ session, request, onClose }: { session?: AdminSession; request?: AdminRequest; onClose: () => void }) {
  const formId = useId();
  const toast = useToast();
  const from = session ? isoToManila(session.starts_at) : request ? isoToManila(request.starts_at) : { date: '', time: '19:00' };
  const until = session ? isoToManila(session.ends_at) : request ? isoToManila(new Date(new Date(request.starts_at).getTime() + 50 * 60_000)) : { date: '', time: '19:50' };
  const initial = {
    topic: session?.topic ?? request?.topic ?? '', description: session?.description ?? '', price: session ? (session.price_minor / 100).toFixed(2) : '',
    date: from.date, start: from.time, end: until.time, seats: String(session?.seats ?? 10), url: session?.meeting_url ?? '',
  };
  const [f, setF] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof typeof initial) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const started = session ? new Date(session.starts_at).getTime() <= Date.now() : false;

  const starts = manilaToIso(f.date, f.start);
  let ends = manilaToIso(f.date, f.end);
  // An end earlier than the start is read as the next day only when the session already runs past midnight.
  if (starts && ends && ends <= starts && session && until.date !== from.date) ends = new Date(new Date(ends).getTime() + 86_400_000).toISOString();
  const minutes = starts && ends ? (new Date(ends).getTime() - new Date(starts).getTime()) / 60_000 : null;

  const save = useMentorshipAction((row: Record<string, unknown>) => mentorshipRpc('admin_save_mentorship_session', row), () => {
    toast.success(session ? 'Session saved' : 'Session opened');
    onClose();
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const price = parsePesoToMinor(f.price);
    const seats = Number(f.seats);
    if (!price) return setProblem('Enter a price in pesos, for example 500.');
    if (!starts || !ends) return setProblem('Choose a day, a start time and an end time.');
    if (minutes! <= 0) return setProblem('The end time must be after the start time.');
    if (!Number.isInteger(seats) || seats < 1) return setProblem('Enter how many seats there are.');
    setProblem(null);
    if (!save.isPending) save.mutate({
      p_id: session?.id ?? null, p_topic: f.topic.trim(), p_description: f.description.trim(), p_price_minor: price, p_starts_at: starts, p_ends_at: ends,
      p_seats: seats, p_meeting_url: f.url.trim() || null, p_request_id: request?.id ?? null,
      p_reason: session ? 'Session details changed' : request ? 'Opened from a member request' : 'Session opened',
    });
  }

  return (
    <EditorDialog title={session ? 'Edit session' : request ? `Open a session for ${request.name}` : 'New session'} onDismiss={onClose} busy={save.isPending}
      dirty={JSON.stringify(f) !== JSON.stringify(initial)}
      footer={<Button form={formId} type="submit" loading={save.isPending} className="ml-auto">{session ? 'Save session' : 'Open session'}</Button>}>
      <form id={formId} className="grid gap-4" onSubmit={submit}>
        {request && <Notice kind="info">{request.name} gets the first seat and pays the price you set here. Other members can join the same session.{request.note && ` Their note: “${request.note}”`}</Notice>}
        <TextField label="Topic" value={f.topic} onChange={set('topic')} minLength={3} maxLength={80} required />
        <TextArea label="Description (optional)" value={f.description} onChange={set('description')} maxLength={1000} rows={3} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Price per seat (₱)" inputMode="decimal" value={f.price} onChange={set('price')} required autoComplete="off"
            hint={session ? 'A new price is for new members only.' : undefined} />
          <TextField label="Seats" type="number" min={Math.max(1, session?.seats_taken ?? 1)} max={500} value={f.seats} onChange={set('seats')} required
            hint={session?.seats_taken ? `${session.seats_taken} already taken` : undefined} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Day" type="date" value={f.date} min={started ? undefined : isoToManila(new Date()).date} onChange={set('date')} disabled={started} required />
          <TextField label="Start time" type="time" value={f.start} onChange={set('start')} disabled={started} required />
          <TextField label="End time" type="time" value={f.end} onChange={set('end')} required />
        </div>
        <p role="status" className="text-sm text-muted">
          Philippine time.{minutes !== null && minutes > 0 && ` Length: ${formatLength(starts!, ends!)}.`}
          {minutes !== null && minutes > FREE_MEET_MINUTES && ' Free Google Meet group calls stop at about 60 minutes.'}
        </p>
        <TextField label="Google Meet or Zoom link" type="url" value={f.url} onChange={set('url')} maxLength={500} autoComplete="off" placeholder="https://meet.google.com/…"
          hint="You can add it later. Only members you approved can open it, from 15 minutes before the start." />
        {session && session.seats_taken > 0 && <p className="text-sm text-muted">If you change the time, members in this session can move to another one for free.</p>}
        {(problem ?? save.error?.message) && <Notice kind="error">{problem ?? save.error?.message}</Notice>}
      </form>
    </EditorDialog>
  );
}

/** Shows whether members can see mentorship, and lets staff switch it. The setting is enforced in the database. */
function MemberSwitch() {
  const toast = useToast();
  const setting = useQuery({
    queryKey: ['admin-mentorship', 'switch'],
    queryFn: async () => {
      const { data, error } = await db().from('settings').select('value').eq('key', 'mentorship_for_members').maybeSingle();
      if (error) throw new Error(mentorshipError(error));
      return data?.value === true;
    },
  });
  const change = useMentorshipAction(async (value: boolean) => {
    const { error } = await db().from('settings').update({ value }).eq('key', 'mentorship_for_members').select('key').single();
    if (error) throw new Error(mentorshipError(error));
  }, (_, value) => toast.success(value ? 'Members can now see mentorship' : 'Mentorship is hidden from members'));
  if (setting.isPending) return null;
  if (setting.isError) return <ErrorNotice error={setting.error} onRetry={() => void setting.refetch()} />;
  const on = setting.data;
  return (
    <Notice kind={on ? 'success' : 'warn'} title={on ? 'Members can see mentorship' : 'Mentorship is hidden from members'}
      action={<Button size="sm" variant={on ? 'secondary' : 'primary'} loading={change.isPending} onClick={() => change.mutate(!on)}>{on ? 'Hide from members' : 'Show to members'}</Button>}>
      {on ? 'They can reserve seats and send requests.' : 'You can prepare sessions now. Before you show it, update your policies to include live sessions.'}
      {change.isError && <span role="alert" className="block text-short">{change.error.message}</span>}
    </Notice>
  );
}

function Requests({ onAccept }: { onAccept: (request: AdminRequest) => void }) {
  const { userId } = useAuth();
  const [page, setPage] = useState(0);
  const requests = useQuery({
    queryKey: ['admin-mentorship', userId, 'requests', page],
    queryFn: async () => {
      const { data, error } = await db().from('mentorship_requests').select('id,user_id,topic,starts_at,note').eq('status', 'pending')
        .order('created_at').order('id').range(page * SESSION_PAGE, (page + 1) * SESSION_PAGE);
      if (error) throw new Error(mentorshipError(error));
      const rows = data.slice(0, SESSION_PAGE);
      const people = rows.length ? await db().from('profiles').select('id,display_name').in('id', rows.map((r) => r.user_id)) : { data: [] };
      const names = new Map((people.data ?? []).map((p) => [p.id as string, p.display_name as string]));
      return { rows: rows.map((r) => ({ ...r, name: names.get(r.user_id) ?? 'Member' })) as AdminRequest[], hasNext: data.length > SESSION_PAGE };
    },
  });
  const decline = useMentorshipAction((args: { id: string; reason: string }) => mentorshipRpc('admin_decline_mentorship_request', { p_request_id: args.id, p_reason: args.reason }));
  return (
    <Section title="Requests from members">
      {decline.isError && <Notice kind="error" className="mb-3">{decline.error.message}</Notice>}
      {requests.isPending ? <LoadingBlock /> : requests.isError ? <ErrorNotice error={requests.error} onRetry={() => void requests.refetch()} /> : requests.data.rows.length === 0 ? (
        <p className="text-sm text-muted">{page ? 'No requests on this page.' : 'No requests are waiting.'}</p>
      ) : (
        <ul className="divide-y divide-line">
          {requests.data.rows.map((r) => {
            const past = new Date(r.starts_at).getTime() <= Date.now();
            return (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-60 text-sm">
                  <p className="font-medium wrap-anywhere">{r.topic}</p>
                  <p className="text-muted">{r.name} · {formatDateTime(r.starts_at)}{past && ' (already passed, choose a new time)'}</p>
                  {r.note && <p className="mt-1 text-muted wrap-anywhere">“{r.note}”</p>}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <Button size="sm" aria-label={`Accept request: ${r.topic}, ${r.name}`} onClick={() => onAccept(r)}>Accept</Button>
                  <ReasonAction label="Decline" busy={decline.isPending} onConfirm={(reason) => decline.mutate({ id: r.id, reason })} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {requests.data && <ListPages page={page} hasNext={requests.data.hasNext} onPage={setPage} />}
    </Section>
  );
}

export function AdminMentorshipPage() {
  const { userId } = useAuth();
  const [past, setPast] = useState(false);
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<{ session?: AdminSession; request?: AdminRequest } | null>(null);
  const sessions = useQuery({
    queryKey: ['admin-mentorship', userId, 'sessions', past, page],
    queryFn: async () => {
      const rows = await mentorshipRpc<AdminSession[]>('admin_mentorship_sessions', { p_past: past, p_offset: page * SESSION_PAGE, p_limit: SESSION_PAGE + 1 });
      return { rows: rows.slice(0, SESSION_PAGE), hasNext: rows.length > SESSION_PAGE };
    },
  });
  const cancel = useMentorshipAction((args: { id: string; reason: string }) => mentorshipRpc('admin_cancel_mentorship_session', { p_session_id: args.id, p_reason: args.reason }));

  return (
    <>
      <PageHeader eyebrow="Content" title="Mentorship" actions={<Button size="sm" onClick={() => setEditor({})}><Plus aria-hidden className="size-4" />New session</Button>}>
        Open live group sessions and answer requests. Payments are checked in <Link to="/admin/payments?for=mentorship" className="font-medium text-accent-text underline">Payments</Link>.
      </PageHeader>
      <div className="space-y-6">
        <MemberSwitch />
        <Requests onAccept={(request) => setEditor({ request })} />
        <Section title="Sessions" actions={
          <div role="group" aria-label="Which sessions" className="flex gap-1">
            {[false, true].map((value) => <Button key={String(value)} size="sm" variant={past === value ? 'secondary' : 'ghost'} aria-pressed={past === value} onClick={() => { setPast(value); setPage(0); }}>{value ? 'Past and cancelled' : 'Upcoming'}</Button>)}
          </div>
        }>
          {cancel.isError && <Notice kind="error" className="mb-3">{cancel.error.message}</Notice>}
          {sessions.isPending ? <LoadingBlock /> : sessions.isError ? <ErrorNotice error={sessions.error} onRetry={() => void sessions.refetch()} /> : sessions.data.rows.length === 0 ? (
            <EmptyState title={page ? 'No sessions on this page' : past ? 'No past sessions' : 'No upcoming sessions'} action={past || page ? undefined : <Button onClick={() => setEditor({})}>Open the first session</Button>} />
          ) : (
            <ul className="divide-y divide-line">
              {sessions.data.rows.map((s) => {
                const query = `for=mentorship&session=${s.id}`;
                return (
                  <li key={s.id} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-72 text-sm">
                        <p className="text-base font-semibold wrap-anywhere">{s.topic} {s.status === 'cancelled' && <Badge tone="short">Cancelled</Badge>}</p>
                        <p className="text-muted">{formatTimeRange(s.starts_at, s.ends_at)}</p>
                        <p><span className="font-medium">{formatPrice(s.price_minor)} per seat</span><span className="text-muted"> · {formatLength(s.starts_at, s.ends_at)} · {s.seats_taken} of {s.seats} seats taken</span></p>
                        {s.cancel_reason && <p className="text-muted wrap-anywhere">Reason: {s.cancel_reason}</p>}
                        {!past && !s.meeting_url && <p className="mt-1 text-warn">No meeting link yet. Add it before the session starts.</p>}
                      </div>
                      {!past && <div className="flex flex-wrap items-end gap-2">
                        <Button size="sm" variant="secondary" aria-label={`Edit ${s.topic}`} onClick={() => setEditor({ session: s })}>Edit</Button>
                        <ReasonAction label="Cancel session" variant="danger" busy={cancel.isPending} onConfirm={(reason) => cancel.mutate({ id: s.id, reason })} />
                      </div>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ButtonLink size="sm" variant="secondary" to={`/admin/payments?status=approved&${query}`} aria-label={`See who paid for ${s.topic}`}>See who paid ({s.paid})</ButtonLink>
                      {s.to_check > 0 && <ButtonLink size="sm" to={`/admin/payments?status=submitted&${query}`}>Check payments ({s.to_check})</ButtonLink>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {sessions.data && <ListPages page={page} hasNext={sessions.data.hasNext} onPage={setPage} />}
          {!past && <p className="mt-4 text-xs text-muted">The reason you give for cancelling is shown to the members. They keep their payment and choose another session.</p>}
        </Section>
      </div>
      {editor && <SessionEditor {...editor} onClose={() => setEditor(null)} />}
    </>
  );
}
