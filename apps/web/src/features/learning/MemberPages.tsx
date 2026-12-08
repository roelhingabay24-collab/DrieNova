import { formatDate, formatMinor } from '@drienova/shared';
import { ArrowRight, Award, BookOpen, CandlestickChart, Compass, Play } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { TradeRow, type TradeWithUpdates } from '@/features/trades/TradeList';
import { useRecentTrades } from '@/features/trades/queries';
import { memberPaymentState, useMemberOrders } from '@/features/payments/memberOrders';
import { useVideoProgress, useVideos } from '@/features/videos/queries';
import { CertificateDialog } from './CertificateDialog';
import { useLibrary, useMemberships, type LibraryCourse } from './queries';
import { buildStudyTracks, type StudyTrack } from './tracks';

function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="motion-fill h-full rounded-full bg-accent" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** A course as a Coursera-style learning row: title, source, progress bar, and direct Resume action. */
function CourseRow({ c, index = 0, wide = false, onCertificate }: { c: LibraryCourse; index?: number; wide?: boolean; onCertificate?: (course: LibraryCourse) => void }) {
  const ratio = c.lessonCount ? c.completed / c.lessonCount : 0;
  const completedAll = c.lessonCount > 0 && c.completed >= c.lessonCount;
  const resumeTo = c.nextLessonId ? `/courses/${c.slug}/lessons/${c.nextLessonId}` : `/courses/${c.slug}`;
  const resumeLabel = c.completed > 0 && c.completed < c.lessonCount ? 'Resume' : completedAll ? 'Review' : 'Start';
  return (
    <div style={{ ['--i' as string]: index }}
      className={`motion-rise flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/40 sm:flex-row sm:items-center sm:justify-between ${wide ? 'sm:px-6' : ''}`}>
      <Link to={`/courses/${c.slug}`} className="min-w-0 flex-1 space-y-2 rounded-md outline-offset-4">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate text-sm font-medium text-ink">{c.title}</p>
          <Badge tone={c.source === 'purchase' ? 'neutral' : 'accent'} className="shrink-0">{c.source === 'purchase' ? 'Owned' : 'With membership'}</Badge>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <Progress value={ratio} label={`${c.title} progress`} />
          <span className="text-xs tabular text-muted">{c.completed} of {c.lessonCount} lessons complete</span>
        </div>
      </Link>
      <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-center">
        {completedAll && onCertificate && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onCertificate(c)}>
            <Award aria-hidden className="size-3.5 text-accent-text" /> Certificate
          </Button>
        )}
        <ButtonLink to={resumeTo} size="sm" variant={c.completed > 0 && c.completed < c.lessonCount ? 'primary' : 'secondary'}>
          <Play aria-hidden className="size-3.5" /> {resumeLabel}
        </ButtonLink>
      </div>
    </div>
  );
}

function StudyTrackCard({ track }: { track: StudyTrack }) {
  const parts = [
    track.courses.length > 0 && `${track.courses.length} ${track.courses.length === 1 ? 'course' : 'courses'}`,
    track.videoCount > 0 && `${track.videoCount} ${track.videoCount === 1 ? 'video' : 'videos'}`,
  ].filter(Boolean).join(' · ');
  return (
    <article className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-wider text-accent-text">
            <Compass aria-hidden className="size-3.5" /> Track {track.step}
          </span>
          <span className="font-mono text-xs tabular text-muted">{track.percent}%</span>
        </div>
        <h3 className="mt-1.5 text-sm font-semibold text-ink">{track.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">{track.subtitle}</p>
      </div>
      <div className="space-y-2.5">
        <div className="space-y-1">
          <Progress value={track.percent / 100} label={`${track.title} progress`} />
          <p className="flex items-center justify-between text-[11px] text-muted">
            <span>{parts}</span>
            <span className="tabular">{track.completedUnits}/{track.totalUnits} done</span>
          </p>
        </div>
        <ButtonLink to={track.nextAction.to} size="sm" variant={track.percent > 0 && track.percent < 100 ? 'primary' : 'secondary'} className="w-full">
          {track.nextAction.label}
        </ButtonLink>
      </div>
    </article>
  );
}

/** A titled group of rows inside one bordered panel. */
function Panel({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h2 id={id} className="text-sm font-medium">{title}</h2>
        {action}
      </div>
      <div className="overflow-hidden rounded-lg border border-line [&>*+*]:border-t [&>*+*]:border-line">{children}</div>
    </section>
  );
}

/** Whole days left in the membership, as a quiet line with a small tone shift near the end. */
function DaysLeft({ until, endingSoon }: { until: string; endingSoon: boolean }) {
  const days = Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 86_400_000));
  return (
    <p className="flex items-baseline gap-2">
      <span className={`font-display text-3xl font-semibold tabular ${endingSoon ? 'text-warn' : ''}`}>{days}</span>
      <span className="text-sm text-muted">{days === 1 ? 'day' : 'days'} left</span>
    </p>
  );
}

function MembershipPanel() {
  const m = useMemberships();
  if (m.isPending) return <Panel id="membership" title="Membership"><div className="p-4"><LoadingBlock label="Loading membership" /></div></Panel>;
  if (m.isError) return <ErrorNotice error={m.error} onRetry={() => m.refetch()} />;
  const s = m.data.summary;
  const live = s.state === 'active' || s.state === 'ending_soon';
  return (
    <Panel id="membership" title="Membership">
      <div className="space-y-3 p-4">
        <p className="text-sm">
          {live ? <>Active until <span className="font-medium">{formatDate(s.activeUntil!)}</span></> :
           s.state === 'expired' ? `Ended ${formatDate(s.lastEndedAt!)}` : 'No membership'}
        </p>
        {live && <DaysLeft until={s.activeUntil!} endingSoon={s.state === 'ending_soon'} />}
        {s.state === 'ending_soon' && <p className="text-[13px] text-muted">Your membership ends soon. Renew any time: new days start after the current period.</p>}
        {!live && <p className="text-sm text-muted">Membership unlocks the trading journal and the community.</p>}
        <ButtonLink to="/membership" variant={live ? 'secondary' : 'primary'} size="sm">{live ? 'Renew' : 'See membership'}</ButtonLink>
      </div>
    </Panel>
  );
}

export function DashboardPage() {
  const { userId, displayName, email } = useAuth();
  const library = useLibrary();
  const trades = useRecentTrades(3);
  const payments = useMemberOrders({ size: 1, pendingOnly: true });
  const [certCourse, setCertCourse] = useState<LibraryCourse | null>(null);
  const open = payments.data?.rows[0];
  const payment = open && memberPaymentState(open);
  const today = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  return (
    <>
      <PageHeader title="Home" />
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.02em]">{displayName ? `Hi, ${displayName}` : 'Welcome back'}</h2>
        <p className="mt-1 text-sm text-muted">{today}</p>
      </div>
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="contents min-w-0 lg:block lg:space-y-8">
          <div className="order-1"><Panel id="continue" title="Continue learning">
            {library.isError ? <div className="p-4"><ErrorNotice error={library.error} onRetry={() => library.refetch()} /></div> :
             library.isPending ? <div className="p-4"><LoadingBlock label="Loading your courses" /></div> :
             library.data.length === 0 ? (
              <div className="p-4">
                <EmptyState icon={<BookOpen />} title="No courses yet" action={<ButtonLink to="/courses" size="sm">Browse courses</ButtonLink>}>
                  Courses you buy, or that come with your membership, show up here with your progress.
                </EmptyState>
              </div>
            ) : library.data.map((c, i) => <CourseRow key={c.id} c={c} index={i} onCertificate={setCertCourse} />)}
          </Panel></div>

          <div className="order-3"><Panel id="recent" title="Latest journal entries"
            action={<Link to="/trades" className="nudge-arrow inline-flex min-h-8 items-center gap-1 text-[13px] text-muted hover:text-ink">Open journal <ArrowRight aria-hidden className="size-3.5" /></Link>}>
            {trades.isError ? <div className="p-4"><ErrorNotice error={trades.error} onRetry={() => trades.refetch()} /></div> :
             trades.isPending ? <div className="p-4"><LoadingBlock label="Loading journal entries" /></div> :
             trades.data.length === 0 ? (
              <div className="p-4">
                <EmptyState icon={<CandlestickChart />} title="No entries to show">Journal entries appear here for members with an active plan.</EmptyState>
              </div>
            ) : (trades.data as TradeWithUpdates[]).map((t, i) => (
              <article key={t.id} aria-label={`${t.instrument} ${t.direction}`}>
                <TradeRow trade={t} to={`/trades?post=${t.id}`} index={i} compact />
              </article>
            ))}
          </Panel></div>
        </div>
        <div className="order-2 space-y-6 lg:sticky lg:top-4 lg:self-start">
          {(payments.isError || (open && payment)) && <Panel id="payment" title="Payment to follow up">
            <div className="space-y-3 p-4">
              {payments.isError ? <ErrorNotice error={payments.error} onRetry={() => void payments.refetch()} /> : open && payment && <>
                <div className="flex flex-wrap items-center gap-2"><Badge tone={payment.tone}>{payment.label}</Badge><span className="text-sm tabular-nums">{formatMinor(open.total_minor)}</span></div>
                <p className="text-sm">{open.order_items?.[0]?.title_snapshot ?? 'Order'}</p>
                <ButtonLink size="sm" variant="secondary" to={`/checkout/${open.id}`}>{payment.action}</ButtonLink>
              </>}
            </div>
          </Panel>}
          <MembershipPanel />
        </div>
      </div>
      {certCourse && userId && (
        <CertificateDialog
          recipientName={displayName ?? email ?? 'Member'}
          courseTitle={certCourse.title}
          courseSlug={certCourse.slug}
          userId={userId}
          courseId={certCourse.id}
          onClose={() => setCertCourse(null)}
        />
      )}
    </>
  );
}

export function LearningPage() {
  const { userId, displayName, email } = useAuth();
  const library = useLibrary();
  const videos = useVideos();
  const videoProgress = useVideoProgress();
  const [certCourse, setCertCourse] = useState<LibraryCourse | null>(null);
  const tracks = useMemo(
    () => buildStudyTracks(library.data ?? [], videos.data ?? [], videoProgress.data),
    [library.data, videos.data, videoProgress.data],
  );
  return (
    <>
      <PageHeader eyebrow="Courses" title="Your courses" actions={<ButtonLink to="/courses" variant="secondary" size="sm">Course catalog</ButtonLink>} />
      {tracks.length > 0 && (
        <section aria-labelledby="study-paths" className="mb-8">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 id="study-paths" className="text-sm font-medium text-ink">Study paths</h2>
            <span className="text-xs text-muted">Ordered progression across courses &amp; library videos</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((track) => <StudyTrackCard key={track.id} track={track} />)}
          </div>
        </section>
      )}
      {library.isError ? <ErrorNotice error={library.error} onRetry={() => library.refetch()} /> :
       library.isPending ? <LoadingBlock /> :
       library.data.length === 0 ? (
        <EmptyState icon={<BookOpen />} title="Your library is empty" action={<ButtonLink to="/courses">Find a course</ButtonLink>}>
          Free preview lessons are open on every course page.
        </EmptyState>
      ) : (
        <ul aria-label="Your courses" className="page-bleed divide-y divide-line border-b border-line">
          {library.data.map((c, i) => <li key={c.id}><CourseRow c={c} index={i} wide onCertificate={setCertCourse} /></li>)}
        </ul>
      )}
      {certCourse && userId && (
        <CertificateDialog
          recipientName={displayName ?? email ?? 'Member'}
          courseTitle={certCourse.title}
          courseSlug={certCourse.slug}
          userId={userId}
          courseId={certCourse.id}
          onClose={() => setCertCourse(null)}
        />
      )}
    </>
  );
}
