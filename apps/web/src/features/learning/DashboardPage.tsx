import { formatDate, formatMinor } from '@drienova/shared';
import { Award, Play } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, ErrorNotice, LoadingBlock } from '@/components/ui/misc';
import { memberPaymentState, useMemberOrders } from '@/features/payments/memberOrders';
import { thumbUrl, useVideoProgress, useVideos } from '@/features/videos/queries';
import { categoryLabel, VideoThumb } from '@/features/videos/VideoThumb';
import { useAuth } from '@/lib/auth';
import { CertificateDialog } from './CertificateDialog';
import { courseToContinue, newVideos } from './home';
import { useLibrary, useMemberships, type LibraryCourse } from './queries';

const DAY_MS = 86_400_000;
const lessonPath = (c: LibraryCourse) => (c.nextLessonId ? `/courses/${c.slug}/lessons/${c.nextLessonId}` : `/courses/${c.slug}`);
const finished = (c: LibraryCourse) => c.lessonCount > 0 && c.completed >= c.lessonCount;

/** The membership in one line: quiet while there is time, gold for the last days. */
function MembershipLine() {
  const m = useMemberships();
  if (m.isPending) return <div className="min-h-11" />;
  if (m.isError) return <ErrorNotice error={m.error} onRetry={() => m.refetch()} />;
  const s = m.data.summary;
  const days = s.activeUntil ? Math.max(1, Math.ceil((new Date(s.activeUntil).getTime() - Date.now()) / DAY_MS)) : 0;
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 sm:justify-end">
      {s.state === 'ending_soon' ? <p className="font-medium text-warn">Membership ends in {days} {days === 1 ? 'day' : 'days'}</p>
        : <p className="text-muted">{s.state === 'active' ? `Member until ${formatDate(s.activeUntil!)}` : s.state === 'expired' ? `Membership ended ${formatDate(s.lastEndedAt!)}` : 'No membership yet'}</p>}
      <ButtonLink to="/membership" variant="secondary" className="min-h-10 text-[15px]">{s.state === 'none' ? 'See membership' : 'Renew'}</ButtonLink>
    </div>
  );
}

/** Shown only while a payment waits for the member or for review. */
function OpenPayment() {
  const payments = useMemberOrders({ size: 1, pendingOnly: true });
  if (payments.isError) return <div className="mt-6"><ErrorNotice error={payments.error} onRetry={() => void payments.refetch()} /></div>;
  const order = payments.data?.rows[0];
  if (!order) return null;
  const state = memberPaymentState(order);
  return (
    <section aria-label="Payment to follow up" className="mt-6 flex flex-col gap-4 border-y border-line py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={state.tone}>{state.label}</Badge>
        <p className="font-medium">{order.order_items?.[0]?.title_snapshot ?? 'Order'}</p>
        <p className="tabular-nums text-muted">{formatMinor(order.total_minor)}</p>
      </div>
      <ButtonLink variant="secondary" className="min-h-10 text-[15px]" to={`/checkout/${order.id}`}>{state.action}</ButtonLink>
    </section>
  );
}

function BigTitle({ children }: { children: ReactNode }) {
  return <h2 className="font-display text-[1.75rem] leading-[1.06] font-semibold text-balance break-words sm:text-[2.25rem]">{children}</h2>;
}

/** The one thing to do here: carry on with the next lesson. */
function ContinueLesson({ course }: { course: LibraryCourse }) {
  const lesson = course.nextLesson;
  const done = finished(course);
  const to = lessonPath(course);
  const watched = lesson && lesson.durationSeconds > 0 ? Math.min(100, (lesson.positionSeconds / lesson.durationSeconds) * 100) : 0;
  const label = !lesson ? 'Open course' : done ? 'Watch again' : lesson.positionSeconds > 0 ? 'Continue lesson' : 'Start lesson';
  return (
    <section aria-label="Continue learning" className="mt-8 grid items-center gap-6 lg:mt-10 lg:grid-cols-[1.35fr_1fr] lg:gap-12">
      {/* The button beside it is the named link; the picture is a larger target for the same place. */}
      <Link to={to} aria-hidden tabIndex={-1} className="group relative block aspect-video overflow-hidden rounded-2xl border border-line">
        <CourseCover slug={course.slug} src={thumbUrl(course.thumbnail_path ?? null)} className="hover-zoom" />
        <span className="absolute inset-0 m-auto grid size-16 place-items-center rounded-full bg-white text-black sm:size-19"><Play className="ml-1 size-7 fill-current" /></span>
        {watched > 0 && <span className="absolute inset-x-0 bottom-0 h-1.5 bg-white/20"><span className="block h-full bg-accent" style={{ width: `${watched}%` }} /></span>}
      </Link>
      <div className="min-w-0">
        <p className="mb-2.5 text-muted">{done ? 'Course finished' : lesson ? `${course.title}, lesson ${lesson.number} of ${course.lessonCount}` : 'Your course'}</p>
        <BigTitle>{(!done && lesson?.title) || course.title}</BigTitle>
        {((!done && lesson?.summary) || course.summary) && <p className="mt-3.5 line-clamp-3 text-[17px] leading-relaxed text-muted">{(!done && lesson?.summary) || course.summary}</p>}
        <ButtonLink to={to} size="lg" className="mt-6 min-h-12 w-full rounded-lg px-6 text-base sm:w-auto">{label}</ButtonLink>
      </div>
    </section>
  );
}

function CourseLine({ c, featured, onCertificate }: { c: LibraryCourse; featured: boolean; onCertificate: (course: LibraryCourse) => void }) {
  const status = c.lessonCount === 0 ? 'Lessons coming soon' : c.completed === 0 ? 'Not started' : `${c.completed} of ${c.lessonCount} lessons complete`;
  return (
    <li className="flex min-h-18 items-center justify-between gap-4 border-b border-line py-3">
      <Link to={`/courses/${c.slug}`} className="min-w-0 flex-1 rounded-md outline-offset-4 hover:underline">
        <span className="block text-[17px] leading-snug font-medium">{c.title}</span>
        <span className="mt-0.5 block text-[15px] text-muted">{status}</span>
        {c.completed > 0 && !finished(c) && (
          <span aria-hidden className="mt-2.5 block h-1 w-40 max-w-full overflow-hidden rounded-full bg-surface-2"><span className="motion-fill block h-full rounded-full bg-accent" style={{ width: `${(c.completed / c.lessonCount) * 100}%` }} /></span>
        )}
      </Link>
      <div className="-mr-3.5 flex shrink-0 items-center gap-1">
        {finished(c) && <Button variant="ghost" className="text-[15px]" onClick={() => onCertificate(c)}><Award aria-hidden className="size-4" /> Certificate</Button>}
        {!featured && c.lessonCount > 0 && (
          <ButtonLink to={lessonPath(c)} variant="ghost" className="text-[15px] text-accent-text" aria-label={`${finished(c) ? 'Review' : c.completed > 0 ? 'Resume' : 'Start'} ${c.title}`}>
            {finished(c) ? 'Review' : c.completed > 0 ? 'Resume' : 'Start'}
          </ButtonLink>
        )}
      </div>
    </li>
  );
}

function SectionTitle({ id, children, to, link }: { id: string; children: ReactNode; to: string; link: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 id={id} className="text-xl font-semibold tracking-[-0.015em]">{children}</h2>
      <Link to={to} className="inline-flex min-h-11 items-center text-[15px] text-muted hover:text-ink hover:underline">{link}</Link>
    </div>
  );
}

/** Up to three of the newest videos the member can watch and has not finished. */
function NewVideos() {
  const videos = useVideos();
  const progress = useVideoProgress();
  if (videos.isError) return <ErrorNotice error={videos.error} onRetry={() => void videos.refetch()} />;
  if (videos.isPending || progress.isPending) return null;
  const list = newVideos(videos.data, progress.data);
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="new-videos">
      <SectionTitle id="new-videos" to="/videos" link="All videos">New videos</SectionTitle>
      <ul className="mt-3 grid gap-4 sm:grid-cols-3 sm:gap-5">
        {list.map((v) => (
          <li key={v.id}>
            <Link to={`/videos/${v.id}`} className="group grid grid-cols-[8rem_1fr] items-center gap-3.5 rounded-lg outline-offset-4 sm:block">
              <VideoThumb video={v} progress={progress.data?.get(v.id)} />
              <span className="min-w-0 sm:mt-3 sm:block">
                <span className="line-clamp-2 leading-snug font-medium group-hover:underline">{v.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{categoryLabel(v.category)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Member home: the next lesson first, then courses and new videos (owner-approved concept, 2026-12-22). */
export function DashboardPage() {
  const { userId, displayName, email } = useAuth();
  const library = useLibrary();
  const [certCourse, setCertCourse] = useState<LibraryCourse | null>(null);
  const next = library.data && courseToContinue(library.data);
  return (
    <div className="pt-7 pb-6 sm:pt-10">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <h1 className="font-display min-w-0 text-[2rem] leading-[1.04] font-semibold text-balance break-words sm:text-[2.75rem]">{displayName ? `Welcome back, ${displayName}.` : 'Welcome back.'}</h1>
        <div className="shrink-0"><MembershipLine /></div>
      </header>
      <OpenPayment />
      {library.isError ? <div className="mt-8"><ErrorNotice error={library.error} onRetry={() => library.refetch()} /></div>
        : library.isPending ? <div className="mt-8 min-h-80"><LoadingBlock label="Loading your courses" /></div>
        : next ? <ContinueLesson course={next} /> : (
          <section className="mt-10 max-w-xl">
            <BigTitle>Pick your first course.</BigTitle>
            <p className="mt-3.5 text-[17px] leading-relaxed text-muted">Courses you buy, or that come with your membership, show up here with your progress.</p>
            <ButtonLink to="/courses" size="lg" className="mt-6 min-h-12 w-full rounded-lg px-6 text-base sm:w-auto">Browse courses</ButtonLink>
          </section>
        )}
      <div className="mt-14 grid gap-12 lg:mt-16 lg:grid-cols-[1fr_1.5fr] lg:gap-14 [&>:only-child]:lg:col-span-2">
        {library.data && library.data.length > 0 && (
          <section aria-labelledby="your-courses">
            <SectionTitle id="your-courses" to="/learn" link="All courses">Your courses</SectionTitle>
            <ul>{library.data.map((c) => <CourseLine key={c.id} c={c} featured={c === next} onCertificate={setCertCourse} />)}</ul>
          </section>
        )}
        <NewVideos />
      </div>
      {certCourse && userId && (
        <CertificateDialog recipientName={displayName ?? email ?? 'Member'} courseTitle={certCourse.title} courseSlug={certCourse.slug}
          userId={userId} courseId={certCourse.id} onClose={() => setCertCourse(null)} />
      )}
    </div>
  );
}
