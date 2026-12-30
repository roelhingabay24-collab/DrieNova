import { formatDateTime, formatLength, formatMinor, formatPrice, formatTimeRange, isoToManila, manilaToIso } from '@drienova/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { TextArea, TextField } from '@/components/ui/field';
import { Badge, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import {
  bookingState, canMove, LINK_OPENS_MS, mentorshipRpc, useMeetingLink, useMentorshipAction, useMentorshipAvailable, useMyMentorship, useUpcomingSessions,
  type Booking, type BookingState, type MentorshipRequest,
} from './queries';

/** The current time, refreshed so the Join button appears without reloading the page. */
function useNow(everyMs = 20_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

const STATE: Record<Exclude<BookingState, 'over'>, { label: string; tone: 'long' | 'warn' | 'short' | 'accent' }> = {
  pay: { label: 'Waiting for payment', tone: 'warn' },
  review: { label: 'Payment being checked', tone: 'accent' },
  rejected: { label: 'Payment not accepted', tone: 'short' },
  confirmed: { label: 'Seat confirmed', tone: 'long' },
  credit: { label: 'Paid, choose a session', tone: 'warn' },
};

function JoinCall({ booking, now }: { booking: Booking; now: number }) {
  const session = booking.mentorship_sessions;
  const open = now >= new Date(session.starts_at).getTime() - LINK_OPENS_MS;
  const link = useMeetingLink(session.id, open);
  if (!open) return <p className="text-sm text-muted">The Join button appears here 15 minutes before the start.</p>;
  if (link.data) return (
    <a href={link.data} target="_blank" rel="noopener noreferrer"
      className="inline-flex min-h-11 w-fit items-center rounded-md bg-accent px-5 text-[15px] font-medium text-accent-ink hover:brightness-110">Join the call</a>
  );
  return link.isError ? <Notice kind="warn">{link.error.message}</Notice> : <p role="status" className="text-sm text-muted">Opening the meeting link…</p>;
}

function BookingRow({ booking, now, moving, onMove, onRelease, busy }: {
  booking: Booking; now: number; moving: boolean; onMove: () => void; onRelease: () => void; busy: boolean;
}) {
  const state = bookingState(booking, now);
  if (state === 'over') return null;
  const session = booking.mentorship_sessions;
  const price = formatMinor(booking.orders.total_minor);
  return (
    <li className="grid gap-3 p-4">
      <div>
        <Badge tone={STATE[state].tone}>{STATE[state].label}</Badge>
        <p className="mt-2 text-lg font-semibold wrap-anywhere">{session.topic}</p>
        {state !== 'credit' && <p className="text-sm text-muted">{formatTimeRange(session.starts_at, session.ends_at)}</p>}
      </div>
      {state === 'credit' && <p className="text-sm text-muted">
        This session is not available any more{session.cancel_reason ? `: “${session.cancel_reason}”` : ''}. Your {price} is kept. Choose any session below, with nothing more to pay.
      </p>}
      {state === 'pay' && <p className="text-sm text-muted">Pay {price} by {formatDateTime(booking.orders.expires_at)} to keep your seat.</p>}
      {state === 'rejected' && <p className="text-sm text-muted">Your payment could not be matched. Send new proof by {formatDateTime(booking.orders.expires_at)} to keep your seat.</p>}
      {state === 'review' && <p className="text-sm text-muted">Your seat is safe while we check your payment. The meeting link stays locked until then.</p>}
      {state === 'confirmed' && <JoinCall booking={booking} now={now} />}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {(state === 'pay' || state === 'rejected') && <>
          <ButtonLink to={`/checkout/${booking.order_id}`}>{state === 'pay' ? 'Continue payment' : 'Send new proof'}</ButtonLink>
          <Button variant="ghost" disabled={busy} onClick={onRelease}>Give up this seat</Button>
        </>}
        {state === 'review' && <ButtonLink to={`/checkout/${booking.order_id}`} variant="secondary">View payment</ButtonLink>}
        {canMove(booking, now) && <Button variant="secondary" aria-pressed={moving} onClick={onMove}>{moving ? 'Keep my current session' : 'I can’t attend, move me'}</Button>}
      </div>
    </li>
  );
}

function RequestSession({ request, now }: { request: MentorshipRequest | null; now: number }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ topic: '', date: '', time: '19:00', note: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const send = useMentorshipAction((at: string) => mentorshipRpc('request_mentorship', { p_topic: f.topic.trim(), p_starts_at: at, p_note: f.note.trim() }), () => {
    setOpen(false);
    setF({ topic: '', date: '', time: '19:00', note: '' });
    toast.success('Request sent');
  });
  const withdraw = useMentorshipAction((id: string) => mentorshipRpc('withdraw_mentorship_request', { p_request_id: id }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const at = manilaToIso(f.date, f.time);
    if (!at) return setProblem('Choose a day and a time.');
    if (new Date(at).getTime() <= Date.now()) return setProblem('Choose a time in the future.');
    setProblem(null);
    if (!send.isPending) send.mutate(at);
  }

  if (request?.status === 'pending') return (
    <Notice kind="info" title="Your request is waiting for an answer" action={<Button size="sm" variant="secondary" loading={withdraw.isPending} onClick={() => withdraw.mutate(request.id)}>Withdraw request</Button>}>
      “{request.topic}” on {formatDateTime(request.starts_at)}. You pay only if the mentor opens the session.
      {withdraw.isError && <span role="alert" className="block text-short">{withdraw.error.message}</span>}
    </Notice>
  );
  return (
    <div className="space-y-3">
      {request?.status === 'declined' && <Notice kind="warn" title={`Your request “${request.topic}” was declined`}>{request.decline_reason}</Notice>}
      {!open ? <Button variant="secondary" onClick={() => setOpen(true)}>Request another topic or time</Button> : (
        <Card className="p-4 sm:p-5">
          <form className="grid gap-4" onSubmit={submit}>
            <h2 className="font-semibold">Request a session</h2>
            <TextField label="Topic" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} minLength={3} maxLength={80} required placeholder="What would you like to learn?" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Day" type="date" value={f.date} min={isoToManila(new Date(now)).date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
              <TextField label="Start time" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} required hint="Philippine time" />
            </div>
            <TextArea label="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} rows={3} />
            <p className="text-sm text-muted">If the mentor accepts, it opens as a group session with a price. A seat is kept for you, and you pay only then.</p>
            {(problem ?? send.error?.message) && <Notice kind="error">{problem ?? send.error?.message}</Notice>}
            <div className="flex gap-2"><Button type="submit" loading={send.isPending}>Send request</Button><Button variant="ghost" onClick={() => { setOpen(false); send.reset(); setProblem(null); }}>Cancel</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}

const tilePart = (at: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', ...options }).format(new Date(at));

/** The day at a glance; the full date and time is the text beside it. */
function DateTile({ at }: { at: string }) {
  return (
    <span aria-hidden className="grid justify-items-center rounded-lg border border-line bg-surface-2/60 py-1.5 leading-tight">
      <span className="text-xs text-muted">{tilePart(at, { month: 'short' })}</span>
      <span className="text-xl font-semibold tabular">{tilePart(at, { day: 'numeric' })}</span>
      <span className="text-xs text-muted">{tilePart(at, { weekday: 'short' })}</span>
    </span>
  );
}

export function MentorshipPage() {
  const now = useNow();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [page, setPage] = useState(0);
  const [movingId, setMovingId] = useState<string | null>(null);
  const available = useMentorshipAvailable();
  const mine = useMyMentorship();
  const sessions = useUpcomingSessions(page);
  const book = useMentorshipAction((id: string) => mentorshipRpc<string>('book_mentorship', { p_session_id: id }), (order) => void navigate(`/checkout/${order}`));
  const release = useMentorshipAction((id: string) => mentorshipRpc('release_mentorship_booking', { p_booking_id: id }), () => toast.success('Seat given up'));
  const move = useMentorshipAction((args: { booking: string; session: string }) => mentorshipRpc('move_mentorship_booking', { p_booking_id: args.booking, p_session_id: args.session }), () => {
    setMovingId(null);
    toast.success('Session changed', 'You are still paid. Nothing more to pay.');
  });

  const bookings = (mine.data?.bookings ?? []).filter((b) => bookingState(b, now) !== 'over');
  // A cancelled session comes first: that member has paid and is waiting to choose.
  const moving = bookings.find((b) => b.id === movingId && canMove(b, now)) ?? bookings.find((b) => b.status === 'credit') ?? null;
  const busy = book.isPending || release.isPending || move.isPending;
  const failed = book.error ?? release.error ?? move.error;
  const booked = new Set(bookings.filter((b) => b.status !== 'credit').map((b) => b.mentorship_sessions.id));

  if (available.isPending || mine.isPending) return <><PageHeader title="Mentorship" /><LoadingBlock label="Loading mentorship" /></>;
  if (available.isError || mine.isError) return <><PageHeader title="Mentorship" /><ErrorNotice error={available.error ?? mine.error} onRetry={() => { void available.refetch(); void mine.refetch(); }} /></>;
  if (!available.data) return <><PageHeader title="Mentorship" /><EmptyState title="Group mentorship is not open right now" action={<ButtonLink to="/learn" variant="secondary">Go to courses</ButtonLink>}>Your courses and videos are still here.</EmptyState></>;

  return (
    <>
      <PageHeader title="Mentorship">Live group sessions on a video call, with time for questions. For learning only: no trading signals and no personal investment advice.</PageHeader>
      <div><div className="max-w-4xl space-y-8">
        {failed && <Notice kind="error">{failed.message}</Notice>}
        {bookings.length > 0 && (
          <section aria-labelledby="my-sessions">
            <h2 id="my-sessions" className="mb-3 text-lg font-semibold">My sessions</h2>
            <Card><ul className="divide-y divide-line">
              {bookings.map((b) => <BookingRow key={b.id} booking={b} now={now} busy={busy} moving={moving?.id === b.id}
                onMove={() => { move.reset(); setMovingId(movingId === b.id ? null : b.id); }}
                onRelease={async () => {
                  if (await confirm({ title: 'Give up this seat?', description: 'Do this only if you have not sent the payment yet. Someone else can then take the seat.', confirmLabel: 'Give up seat', cancelLabel: 'Keep it', tone: 'warn' })) release.mutate(b.id);
                }} />)}
            </ul></Card>
          </section>
        )}

        <section aria-labelledby="upcoming">
          <h2 id="upcoming" className="mb-1 text-lg font-semibold">{moving ? 'Choose another session' : 'Upcoming sessions'}</h2>
          {moving && <p className="mb-3 text-sm text-muted">You already paid {formatMinor(moving.orders.total_minor)}, so there is nothing more to pay.{moving.status === 'confirmed' && ' You can move to a session with the same or a lower price.'}</p>}
          {sessions.isPending ? <LoadingBlock /> : sessions.isError ? <ErrorNotice error={sessions.error} onRetry={() => void sessions.refetch()} /> : sessions.data.rows.length === 0 ? (
            <EmptyState title={page ? 'No sessions on this page' : 'No sessions are open yet'}>New sessions appear here when the mentor opens them.</EmptyState>
          ) : (
            <Card className="mt-3"><ul className="divide-y divide-line">
              {sessions.data.rows.map((s) => {
                const costsMore = moving?.status === 'confirmed' && s.price_minor > moving.orders.total_minor;
                return (
                  <li key={s.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-3 p-4 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto] sm:items-center">
                    <DateTile at={s.starts_at} />
                    <div className="min-w-0">
                      <p className="font-semibold wrap-anywhere">{s.topic}</p>
                      <p className="text-sm text-muted">{formatTimeRange(s.starts_at, s.ends_at)}</p>
                      <p className="text-sm"><span className="font-semibold">{formatPrice(s.price_minor)}</span><span className="text-muted"> · {formatLength(s.starts_at, s.ends_at)}</span></p>
                      {s.description && <p className="mt-1 text-sm text-muted whitespace-pre-line wrap-anywhere">{s.description}</p>}
                    </div>
                    {booked.has(s.id) ? <Badge tone="accent" className="col-start-2 w-fit sm:col-start-auto">Your session</Badge> : costsMore ? <Badge className="col-start-2 w-fit sm:col-start-auto">Costs more</Badge> : s.seats_left === 0 ? <Badge className="col-start-2 w-fit sm:col-start-auto">Full</Badge> : (
                      <div className="col-start-2 flex items-center gap-3 max-sm:justify-between sm:col-start-auto">
                        <span className="text-sm text-muted">{s.seats_left} {s.seats_left === 1 ? 'seat' : 'seats'} left</span>
                        <Button disabled={busy} aria-label={`${moving ? 'Move here' : 'Reserve a seat'}: ${s.topic}, ${formatTimeRange(s.starts_at, s.ends_at)}`}
                          onClick={async () => {
                            if (!moving) return book.mutate(s.id);
                            if (await confirm({ title: 'Move to this session?', description: `${s.topic}, ${formatTimeRange(s.starts_at, s.ends_at)}.${moving.status === 'confirmed' && !moving.free_move ? ' You can move only once.' : ''}`, confirmLabel: 'Move here', cancelLabel: 'Not now' })) move.mutate({ booking: moving.id, session: s.id });
                          }}>{moving ? 'Move here' : 'Reserve'}</Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul></Card>
          )}
          {(page > 0 || sessions.data?.hasNext) && <nav aria-label="Session pages" className="mt-3 flex items-center gap-3">
            <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <span aria-live="polite" className="text-sm text-muted">Page {page + 1}</span>
            <Button size="sm" variant="secondary" disabled={!sessions.data?.hasNext} onClick={() => setPage(page + 1)}>Next</Button>
          </nav>}
        </section>

        <RequestSession request={mine.data.request} now={now} />
      </div></div>
    </>
  );
}
