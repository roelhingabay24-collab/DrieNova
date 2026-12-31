import { formatPrice } from '@drienova/shared';
import { Award, BookOpen, Check, CheckCircle2, ChevronDown, Clock, Lock, PlayCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useContext, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ConfigNotice } from '@/app/guards';
import { Button, ButtonLink } from '@/components/ui/button';
import { AppShellContext, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';
import { Container } from '@/layouts/Layouts';
import { useCheckout } from '@/features/checkout/useCheckout';
import { CertificateDialog } from '@/features/learning/CertificateDialog';
import { CourseCover } from '@/components/chart/CourseCover';
import { RiskNote } from '@/components/brand';
import { CourseRow } from './CourseCard';
import { thumbUrl } from '../videos/queries';
import { courseStats, formatDuration, formatRunTime, useCourse, useCourseAccess, useCourses, usePlans } from './queries';
import { PricingCards, PricingFaq, PromoField } from '../membership/PricingCards';

export function CatalogPage() {
  const inApp = useContext(AppShellContext);
  const courses = useCourses();
  const grid = (
    <>
      <ConfigNotice />
      {courses.isError ? <ErrorNotice error={courses.error} onRetry={() => courses.refetch()} /> :
       courses.isPending && courses.fetchStatus !== 'idle' ? <LoadingBlock label="Loading courses" /> :
       !courses.data?.length ? (
        <EmptyState icon={<BookOpen className="size-8" />} title="No courses published yet">
          Courses appear here as soon as they are published.
        </EmptyState>
      ) : (
        <ul className="border-t border-line">
          {courses.data.map((c) => <CourseRow key={c.id} course={c} headingLevel={2} />)}
        </ul>
      )}
    </>
  );

  if (inApp) {
    return (
      <>
        <PageHeader title="Course catalog" actions={<ButtonLink to="/learn" variant="secondary" size="sm">Your courses</ButtonLink>}>
          One-time purchase with no end date. Every course includes free preview lessons.
        </PageHeader>
        <div className="pb-8">{grid}</div>
      </>
    );
  }

  return (
    <>
      <Container className="py-12 sm:py-16">
        <h1 className="font-display text-4xl font-semibold break-words sm:text-5xl">Courses</h1>
        <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-muted">
          Video courses you buy once and keep, with no end date. Preview lessons are free to watch without an account.
        </p>
        <div className="mt-10">{grid}</div>
      </Container>
    </>
  );
}

export function CourseDetailPage() {
  const inApp = useContext(AppShellContext);
  const { slug } = useParams();
  const { userId, displayName, email } = useAuth();
  const course = useCourse(slug);
  const access = useCourseAccess(course.data?.id, userId);
  const checkout = useCheckout();
  const [promo, setPromo] = useState('');
  const [certOpen, setCertOpen] = useState(false);
  // Disclosed before purchase: a course included in a membership is only open while the membership lasts.
  const inPlans = useQuery({
    queryKey: ['course-plans', course.data?.id],
    enabled: Boolean(course.data?.id),
    queryFn: async () => {
      const { data } = await db().from('plan_courses').select('plans(name, enabled)').eq('course_id', course.data!.id);
      return ((data ?? []) as unknown as { plans: { name: string; enabled: boolean } | null }[]).filter((r) => r.plans?.enabled).map((r) => r.plans!.name);
    },
  });
  const completedLessons = useQuery({
    queryKey: ['course-completed-lessons', userId, course.data?.id],
    enabled: isConfigured && Boolean(userId && course.data?.id),
    queryFn: async () => {
      const { data, error } = await db().from('lesson_progress')
        .select('lesson_id, completed_at, lessons!inner(chapters!inner(course_id))')
        .eq('user_id', userId!).eq('lessons.chapters.course_id', course.data!.id).not('completed_at', 'is', null);
      if (error) throw error;
      return new Set((data ?? []).map((row) => row.lesson_id as string));
    },
  });

  const wrap = (node: React.ReactNode) => (inApp ? <div className="py-6">{node}</div> : <Container className="py-12">{node}</Container>);
  if (course.isError) return wrap(<ErrorNotice error={course.error} onRetry={() => course.refetch()} />);
  if (course.isPending && course.fetchStatus !== 'idle') return wrap(<LoadingBlock label="Loading course" />);
  if (!course.data) {
    return wrap(<><ConfigNotice /><EmptyState title="Course not found" action={<ButtonLink to="/courses" variant="secondary">Back to courses</ButtonLink>}>It may have been unpublished or the link is mistyped.</EmptyState></>);
  }

  const c = course.data;
  const hasAccess = access.data?.has_access ?? false;
  const lessons = c.chapters.flatMap((ch) => ch.lessons);
  const doneSet = completedLessons.data ?? new Set<string>();
  const doneCount = lessons.filter((l) => doneSet.has(l.id)).length;
  const nextLesson = lessons.find((l) => !doneSet.has(l.id)) ?? lessons[0];
  const pct = lessons.length > 0 ? Math.round((doneCount / lessons.length) * 100) : 0;
  const stats = courseStats(c.chapters);
  const run = formatRunTime(stats.seconds);
  const firstPreview = lessons.find((l) => l.is_preview);
  // The introduction is the chapter at position 0 (ADR 0017).
  const hasIntro = c.chapters[0]?.sort_order === 0;

  const buyBox = (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xl shadow-shade/[0.06]">
      <div className="aspect-[21/9] lg:aspect-video"><CourseCover slug={c.slug} src={thumbUrl(c.thumbnail_path)} /></div>
      <div className="p-6">
        {hasAccess ? (
          <>
            <p className="flex items-center gap-2 font-semibold text-long"><Check aria-hidden className="size-5" /> In your library</p>
            {lessons.length > 0 && (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Course progress</span>
                  <span className="tabular">{doneCount} of {lessons.length} complete ({pct}%)</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Course completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <div className="motion-fill h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )}
            {nextLesson && (
              <ButtonLink to={`/courses/${c.slug}/lessons/${nextLesson.id}`} className="mt-4 w-full" size="lg">
                {doneCount > 0 && doneCount < lessons.length ? 'Resume learning' : doneCount === lessons.length && lessons.length > 0 ? 'Review course' : 'Start learning'}
              </ButtonLink>
            )}
            {userId && lessons.length > 0 && doneCount === lessons.length && (
              <Button type="button" variant="secondary" size="md" className="mt-2.5 w-full" onClick={() => setCertOpen(true)}>
                <Award aria-hidden className="size-4 text-accent-text" /> View certificate
              </Button>
            )}
          </>
        ) : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); checkout.mutate({ kind: 'course', productId: c.id, promoCode: promo || undefined }); }}>
            {lessons.length === 0 && <Notice title="No lessons published yet">This course has no published lessons at the moment. Lessons are listed on this page as they are released.</Notice>}
            <p className="font-display text-4xl font-semibold tabular">{formatPrice(c.price_minor)}</p>
            <Button type="submit" size="lg" className="w-full" loading={checkout.isPending}>
              {userId ? 'Buy course' : 'Sign in to buy'}
            </Button>
            {!userId && <p className="text-center text-[13px] text-muted">New here? Your account is created when you sign in with Google.</p>}
            {firstPreview && (
              <ButtonLink to={`/courses/${c.slug}/lessons/${firstPreview.id}`} variant="secondary" size="lg" className="w-full">
                <PlayCircle aria-hidden className="size-4" /> {hasIntro && firstPreview === lessons[0] ? 'Watch the introduction' : 'Watch a free preview'}
              </ButtonLink>
            )}
            <PromoField value={promo} onChange={setPromo} />
            {checkout.isError && <Notice kind="error">{(checkout.error as Error).message}</Notice>}
            <ul aria-label="Course benefits" className="space-y-2 border-t border-line pt-4 text-sm text-muted">
              <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> One-time payment, no end date</li>
              {lessons.length > 0 && <>
                <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> Replay lessons at your own pace</li>
                <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> Track your progress and resume where you left off</li>
                <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> Earn a certificate when you finish every lesson</li>
              </>}
              <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> Pay by bank transfer or e-wallet QR</li>
              <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> No card, no gateway, no auto-renew</li>
            </ul>
            <p className="text-[13px] text-muted">See the <Link to="/legal/payments" className="underline underline-offset-4 hover:text-ink">payment</Link> and <Link to="/legal/refunds" className="underline underline-offset-4 hover:text-ink">refund</Link> policies before you buy.</p>
            {(inPlans.data?.length ?? 0) > 0 && (
              <p className="border-t border-line pt-4 text-[13px] text-muted">
                Also included with {inPlans.data!.join(', ')}, but only while that membership is active. Buying the course keeps your access after a membership ends.
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );

  const curriculumBody = (
    <div className={inApp ? 'min-w-0' : 'lg:col-start-1 lg:row-start-1 lg:pr-6'}>
      {c.description && (
        <section aria-labelledby="about">
          <h2 id="about" className="text-xl font-semibold">About this course</h2>
          <div className="mt-3 max-w-2xl whitespace-pre-line leading-relaxed text-muted">{c.description}</div>
        </section>
      )}

      <section aria-labelledby="curriculum" className={c.description ? 'mt-10' : ''}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="curriculum" className="text-xl font-semibold">Curriculum</h2>
          {stats.lessons > 0 && <p className="text-sm text-muted">{stats.lessons} {stats.lessons === 1 ? 'lesson' : 'lessons'}{run && <> · {run}</>}</p>}
        </div>
        {lessons.length === 0 ? (
          <p className="mt-4 border-y border-line py-6 text-sm text-muted">No lessons are published yet. Each lesson is listed here when it is released.</p>
        ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
          {c.chapters.map((ch, i) => {
            const chStats = courseStats([ch]);
            const chDone = ch.lessons.filter((l) => doneSet.has(l.id)).length;
            return (
              <details key={ch.id} open={i === 0 || (hasIntro && i === 1)} className="group border-b border-line last:border-0">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 hover:bg-surface-2/60 [&::-webkit-details-marker]:hidden">
                  <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  <span className="flex-1 font-medium">{ch.title}</span>
                  <span className="text-[13px] tabular text-muted">
                    {hasAccess && ch.lessons.length > 0 ? `${chDone}/${ch.lessons.length} complete · ` : ''}
                    {chStats.lessons} {chStats.lessons === 1 ? 'lesson' : 'lessons'}{formatRunTime(chStats.seconds) && <> · {formatRunTime(chStats.seconds)}</>}
                  </span>
                </summary>
                <ol className="border-t border-line">
                  {ch.lessons.map((l) => {
                    const open = hasAccess || l.is_preview;
                    const done = doneSet.has(l.id);
                    const row = (
                      <span className="flex min-h-11 items-center gap-3 px-5 py-2 pl-12 text-sm">
                        {done ? <CheckCircle2 aria-label="Completed" className="size-4 shrink-0 text-long" />
                          : open ? <PlayCircle aria-hidden className="size-4 shrink-0 text-accent-text" />
                          : <Lock aria-hidden className="size-4 shrink-0 text-muted" />}
                        <span className="flex-1">{l.title}</span>
                        {l.is_preview && !hasAccess && <span className="text-[13px] font-medium text-accent-text">Preview</span>}
                        {formatDuration(l.duration_seconds) && <span className="font-mono text-xs text-muted tabular">{formatDuration(l.duration_seconds)}</span>}
                        {!open && <span className="sr-only">(locked)</span>}
                      </span>
                    );
                    return (
                      <li key={l.id}>
                        {open ? <Link to={`/courses/${c.slug}/lessons/${l.id}`} className="block transition-colors hover:bg-surface-2">{row}</Link> : row}
                      </li>
                    );
                  })}
                </ol>
              </details>
            );
          })}
        </div>
        )}
      </section>
      <RiskNote className="mt-10 max-w-2xl" />
    </div>
  );

  if (inApp) {
    return (
      <>
        <PageHeader eyebrow="Courses" title={c.title}
          actions={<ButtonLink to="/learn" variant="ghost" size="sm">Your courses</ButtonLink>}>
          {c.summary}
        </PageHeader>
        <div className="grid gap-8 pb-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          {curriculumBody}
          <aside className="lg:sticky lg:top-16 lg:self-start">{buyBox}</aside>
        </div>
        {certOpen && userId && (
          <CertificateDialog
            recipientName={displayName ?? email ?? 'Member'}
            courseTitle={c.title}
            courseSlug={c.slug}
            userId={userId}
            courseId={c.id}
            onClose={() => setCertOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <section className="border-b border-line bg-chart-bg text-chart-ink dark:bg-surface">
        <Container className="grid gap-8 py-10 md:py-14 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="lg:pr-6">
            <nav aria-label="Breadcrumb" className="text-sm text-chart-text"><Link to="/courses" className="hover:text-white">Courses</Link> <span aria-hidden>›</span> <span aria-current="page" className="text-chart-muted">{c.title}</span></nav>
            <h1 className="font-display mt-4 text-4xl font-semibold leading-[1.05] text-white sm:text-5xl">{c.title}</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-chart-muted">{c.summary}</p>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-chart-muted">
              <li className="flex items-center gap-1.5"><BookOpen aria-hidden className="size-4 text-chart-accent" />
                {stats.lessons > 0 ? <>{stats.chapters} {stats.chapters === 1 ? 'chapter' : 'chapters'}, {stats.lessons} {stats.lessons === 1 ? 'lesson' : 'lessons'}</> : 'Lessons not published yet'}
              </li>
              {run && <li className="flex items-center gap-1.5"><Clock aria-hidden className="size-4 text-chart-accent" />{run} of video</li>}
              {stats.previews > 0 && <li className="flex items-center gap-1.5"><PlayCircle aria-hidden className="size-4 text-chart-accent" />{stats.previews} free {stats.previews === 1 ? 'preview' : 'previews'}</li>}
            </ul>
          </div>
        </Container>
      </section>

      <Container className="grid gap-10 pb-16 pt-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <aside className="lg:sticky lg:top-20 lg:col-start-2 lg:row-start-1 lg:-mt-64 lg:self-start">{buyBox}</aside>
        {curriculumBody}
      </Container>
    </>
  );
}

/** The membership terms in the words of the membership and payment policies (features/legal/content.ts). */
const MEMBERSHIP_TERMS: { term: string; detail: ReactNode }[] = [
  { term: 'How long it lasts', detail: 'The number of days shown on the plan, counted from when your payment is verified.' },
  { term: 'Renewal', detail: 'Never automatic. To continue, make a new payment. Renewing early adds the new days after your current period ends, so none are lost.' },
  { term: 'How to pay', detail: 'Bank transfer or e-wallet QR from your own app, then upload the receipt. Every payment is checked by hand. No cards, no gateway, no automatic deductions.' },
  { term: 'When it ends', detail: 'Membership videos, the chart library and courses included only through the plan lock. Your account and any course you bought separately stay.' },
  { term: 'Refunds', detail: <>Covered by the <Link to="/legal/refunds" className="underline underline-offset-4 hover:text-ink">refund and cancellation policy</Link>.</> },
];

/** The band behind the plans: falls, turns and rises. Decorative; colours are the chart's own tokens. */
function PricingRibbon() {
  return (
    <div aria-hidden className="pricing-ribbon">
      <svg viewBox="0 0 1440 480" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ribbon-fall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--chart-down)" /><stop offset="1" stopColor="var(--gold)" /></linearGradient>
          <linearGradient id="ribbon-rise" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="var(--accent)" /><stop offset="0.55" stopColor="var(--chart-accent)" /><stop offset="1" stopColor="var(--chart-up)" /></linearGradient>
        </defs>
        <path d="M0 60 C 260 70 420 210 760 400 L 700 480 C 420 330 220 190 0 170 Z" fill="url(#ribbon-fall)" />
        <path d="M640 480 L 1440 0 L 1440 170 L 880 480 Z" fill="url(#ribbon-rise)" />
      </svg>
    </div>
  );
}

export function PricingPage() {
  const plans = usePlans();
  const checkout = useCheckout();
  return (
    <Container className="py-12 sm:py-16">
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-[clamp(2.75rem,12vw,5.5rem)] font-semibold leading-[0.95]">Membership</h1>
        <p className="mt-5 text-pretty text-[17px] leading-relaxed text-muted">
          Video tutorials, the chart library and the courses in your plan, for a fixed number of days.
        </p>
      </header>
      <div className="mt-10"><ConfigNotice /></div>
      {plans.isError ? <ErrorNotice error={plans.error} onRetry={() => plans.refetch()} /> :
       plans.isPending && plans.fetchStatus !== 'idle' ? <LoadingBlock label="Loading plans" /> :
       !plans.data?.length ? <EmptyState title="Membership opens soon">Plans will be listed here once enabled.</EmptyState> : (
        <PricingCards plans={plans.data} checkout={checkout} backdrop={<PricingRibbon />} />
      )}
      <section aria-labelledby="terms" className="mt-16 grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div>
          <h2 id="terms" className="font-display text-2xl font-semibold sm:text-3xl">How membership works</h2>
          <p className="mt-3 text-sm text-muted">
            The full terms are in the <Link to="/legal/membership" className="underline underline-offset-4 hover:text-ink">membership and access</Link> and{' '}
            <Link to="/legal/payments" className="underline underline-offset-4 hover:text-ink">payment</Link> policies.
          </p>
        </div>
        <dl className="border-t border-line">
          {MEMBERSHIP_TERMS.map(({ term, detail }) => (
            <div key={term} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-sm font-semibold">{term}</dt>
              <dd className="text-sm leading-relaxed text-muted">{detail}</dd>
            </div>
          ))}
        </dl>
      </section>
      <PricingFaq />
      <RiskNote className="mt-12 max-w-3xl" />
    </Container>
  );
}

export function NotFoundPage() {
  return (
    <Container className="py-20">
      <EmptyState title="That page does not exist" action={<ButtonLink to="/">Go to the home page</ButtonLink>}>Check the address, or start from the home page.</EmptyState>
    </Container>
  );
}
