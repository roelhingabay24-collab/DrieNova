import { formatPrice } from '@drienova/shared';
import { BookOpen, Check, ChevronDown, Clock, Lock, PlayCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ConfigNotice } from '@/app/guards';
import { Button, ButtonLink } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { Container } from '@/layouts/Layouts';
import { useCheckout } from '@/features/checkout/useCheckout';
import { CourseCover } from '@/components/chart/CourseCover';
import { RiskNote } from '@/components/brand';
import { CourseCard } from './CourseCard';
import { courseStats, formatDuration, formatRunTime, useCourse, useCourseAccess, useCourses, usePlans } from './queries';

export function CatalogPage() {
  const courses = useCourses();
  return (
    <>
      <section className="border-b border-line bg-surface">
        <Container className="py-12 md:py-16">
          <p className="text-[13px] font-medium text-accent-text">Course library</p>
          <h1 className="font-display mt-3 text-4xl font-semibold sm:text-5xl">Courses</h1>
          <p className="mt-3 max-w-2xl text-[17px] text-muted">One-time purchase, yours to keep. Every course has free preview lessons you can watch without an account.</p>
        </Container>
      </section>
      <Container className="py-12">
        <ConfigNotice />
        {courses.isError ? <ErrorNotice error={courses.error} onRetry={() => courses.refetch()} /> :
         courses.isPending && courses.fetchStatus !== 'idle' ? <LoadingBlock label="Loading courses" /> :
         !courses.data?.length ? (
          <EmptyState icon={<BookOpen className="size-8" />} title="No courses published yet">
            Courses appear here as soon as they are published.
          </EmptyState>
        ) : (
          <ul className={`grid gap-5 sm:grid-cols-2 ${courses.data.length >= 3 ? 'lg:grid-cols-3' : 'lg:max-w-4xl'}`}>
            {courses.data.map((c, i) => <li key={c.id}><CourseCard course={c} index={i} headingLevel={2} /></li>)}
          </ul>
        )}
      </Container>
    </>
  );
}

function PromoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="min-h-11 cursor-pointer text-sm font-medium text-accent-text underline-offset-4 hover:underline">Have a promo code?</button>;
  }
  return <TextField label="Promo code" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} autoCapitalize="characters" maxLength={32}
    hint="Applied on the next step. One code per order." />;
}

export function CourseDetailPage() {
  const { slug } = useParams();
  const { userId } = useAuth();
  const course = useCourse(slug);
  const access = useCourseAccess(course.data?.id, userId);
  const checkout = useCheckout();
  const [promo, setPromo] = useState('');
  // Disclosed before purchase: a course included in a membership is only open while the membership lasts.
  const inPlans = useQuery({
    queryKey: ['course-plans', course.data?.id],
    enabled: Boolean(course.data?.id),
    queryFn: async () => {
      const { data } = await db().from('plan_courses').select('plans(name, enabled)').eq('course_id', course.data!.id);
      return ((data ?? []) as unknown as { plans: { name: string; enabled: boolean } | null }[]).filter((r) => r.plans?.enabled).map((r) => r.plans!.name);
    },
  });

  if (course.isError) return <Container className="py-12"><ErrorNotice error={course.error} onRetry={() => course.refetch()} /></Container>;
  if (course.isPending && course.fetchStatus !== 'idle') return <Container className="py-12"><LoadingBlock label="Loading course" /></Container>;
  if (!course.data) {
    return <Container className="py-12"><ConfigNotice /><EmptyState title="Course not found" action={<ButtonLink to="/courses" variant="secondary">Back to courses</ButtonLink>}>It may have been unpublished or the link is mistyped.</EmptyState></Container>;
  }

  const c = course.data;
  const hasAccess = access.data?.has_access ?? false;
  const lessons = c.chapters.flatMap((ch) => ch.lessons);
  const stats = courseStats(c.chapters);
  const run = formatRunTime(stats.seconds);
  const firstPreview = lessons.find((l) => l.is_preview);

  const buyBox = (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xl shadow-black/[0.06]">
      <div className="aspect-[16/9]"><CourseCover slug={c.slug} /></div>
      <div className="p-6">
        {hasAccess ? (
          <>
            <p className="flex items-center gap-2 font-semibold text-long"><Check aria-hidden className="size-5" /> In your library</p>
            <ButtonLink to={`/courses/${c.slug}/lessons/${lessons[0]?.id ?? ''}`} className="mt-4 w-full" size="lg">Start learning</ButtonLink>
          </>
        ) : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); checkout.mutate({ kind: 'course', productId: c.id, promoCode: promo || undefined }); }}>
            <p className="font-display text-4xl font-semibold tabular">{formatPrice(c.price_minor)}</p>
            <Button type="submit" size="lg" className="w-full" loading={checkout.isPending}>
              {userId ? 'Buy course' : 'Sign in to buy'}
            </Button>
            {!userId && <p className="text-center text-[13px] text-muted">New here? <Link to="/apply" className="font-medium text-accent-text hover:underline">Request an invitation</Link></p>}
            {firstPreview && (
              <ButtonLink to={`/courses/${c.slug}/lessons/${firstPreview.id}`} variant="secondary" size="lg" className="w-full">
                <PlayCircle aria-hidden className="size-4" /> Watch a free preview
              </ButtonLink>
            )}
            <PromoField value={promo} onChange={setPromo} />
            {checkout.isError && <Notice kind="error">{(checkout.error as Error).message}</Notice>}
            <ul className="space-y-2 border-t border-line pt-4 text-sm text-muted">
              <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> One-time payment, yours to keep</li>
              <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> Pay by bank transfer or e-wallet QR</li>
              <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-long" /> No card, no gateway, no auto-renew</li>
            </ul>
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

  return (
    <>
      <section className="bg-chart-bg text-[#e3e8ef]">
        <Container className="grid gap-8 py-10 md:py-14 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="lg:pr-6">
            <nav aria-label="Breadcrumb" className="text-sm text-[#8d9ab0]"><Link to="/courses" className="hover:text-white">Courses</Link> <span aria-hidden>›</span> <span aria-current="page" className="text-[#c4cddb]">{c.title}</span></nav>
            <h1 className="font-display mt-4 text-4xl font-semibold leading-[1.05] text-white sm:text-5xl">{c.title}</h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#b6c1d2]">{c.summary}</p>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#c4cddb]">
              <li className="flex items-center gap-1.5"><BookOpen aria-hidden className="size-4 text-[#82a6ff]" />{stats.chapters} {stats.chapters === 1 ? 'chapter' : 'chapters'}, {stats.lessons} {stats.lessons === 1 ? 'lesson' : 'lessons'}</li>
              {run && <li className="flex items-center gap-1.5"><Clock aria-hidden className="size-4 text-[#82a6ff]" />{run} of video</li>}
              {stats.previews > 0 && <li className="flex items-center gap-1.5"><PlayCircle aria-hidden className="size-4 text-[#82a6ff]" />{stats.previews} free {stats.previews === 1 ? 'preview' : 'previews'}</li>}
            </ul>
          </div>
        </Container>
      </section>

      <Container className="grid gap-10 pb-16 pt-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <aside className="lg:sticky lg:top-20 lg:col-start-2 lg:row-start-1 lg:-mt-64 lg:self-start">{buyBox}</aside>

        <div className="lg:col-start-1 lg:row-start-1 lg:pr-6">
          {c.description && (
            <section aria-labelledby="about">
              <h2 id="about" className="text-xl font-semibold">About this course</h2>
              <div className="mt-3 max-w-2xl whitespace-pre-line leading-relaxed text-muted">{c.description}</div>
            </section>
          )}

          <section aria-labelledby="curriculum" className="mt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="curriculum" className="text-xl font-semibold">Curriculum</h2>
              <p className="text-sm text-muted">{stats.lessons} lessons{run && <> · {run}</>}</p>
            </div>
            <div className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
              {c.chapters.map((ch, i) => {
                const chStats = courseStats([ch]);
                return (
                  <details key={ch.id} open={i === 0} className="group border-b border-line last:border-0">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 hover:bg-surface-2/60 [&::-webkit-details-marker]:hidden">
                      <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                      <span className="flex-1 font-medium">{ch.title}</span>
                      <span className="text-[13px] text-muted">{chStats.lessons} {chStats.lessons === 1 ? 'lesson' : 'lessons'}{formatRunTime(chStats.seconds) && <> · {formatRunTime(chStats.seconds)}</>}</span>
                    </summary>
                    <ol className="border-t border-line">
                      {ch.lessons.map((l) => {
                        const open = hasAccess || l.is_preview;
                        const row = (
                          <span className="flex min-h-11 items-center gap-3 px-5 py-2 pl-12 text-sm">
                            {open ? <PlayCircle aria-hidden className="size-4 shrink-0 text-accent-text" /> : <Lock aria-hidden className="size-4 shrink-0 text-muted" />}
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
          </section>
          <RiskNote className="mt-10 max-w-2xl" />
        </div>
      </Container>
    </>
  );
}

export function PricingPage() {
  const plans = usePlans();
  const checkout = useCheckout();
  const [promo, setPromo] = useState('');
  return (
    <Container className="py-12">
      <PageHeader eyebrow="Membership" title="The journal, the community and the courses">
        For invited members. Memberships run for a fixed number of days and renew manually: nothing is charged automatically.
        Renewing early adds the new period after your current one ends, so no days are lost.
      </PageHeader>
      <ConfigNotice />
      {plans.isError ? <ErrorNotice error={plans.error} onRetry={() => plans.refetch()} /> :
       plans.isPending && plans.fetchStatus !== 'idle' ? <LoadingBlock label="Loading plans" /> :
       !plans.data?.length ? <EmptyState title="Membership opens soon">Plans will be listed here once enabled.</EmptyState> : (
        <div className="grid gap-4 md:grid-cols-2">
          {plans.data.map((p) => (
            <Card key={p.id} className="flex flex-col p-6">
              <h2 className="text-2xl font-semibold">{p.name}</h2>
              <p className="font-display mt-2 text-4xl font-semibold tabular">{formatPrice(p.price_minor)}<span className="font-sans text-base font-normal text-muted"> / {p.duration_days} days</span></p>
              {p.description && <p className="mt-3 text-sm text-muted">{p.description}</p>}
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.includes_trade_feed && <li className="flex gap-2"><Check aria-hidden className="size-4 text-long" /> The mentor’s trading journal (each entry visible for 30 days)</li>}
                {p.includes_community && <li className="flex gap-2"><Check aria-hidden className="size-4 text-long" /> Member community</li>}
                <li className="flex gap-2"><Check aria-hidden className="size-4 shrink-0 text-long" /> Membership videos</li>
                {p.courseTitles.length > 0 && <li className="flex gap-2"><Check aria-hidden className="size-4 shrink-0 text-long" /> <span>Courses while active<span className="mt-0.5 block text-muted">{p.courseTitles.join(', ')}</span></span></li>}
              </ul>
              <form className="mt-6 space-y-3" onSubmit={(e) => { e.preventDefault(); checkout.mutate({ kind: 'plan', productId: p.id, promoCode: promo || undefined }); }}>
                <PromoField value={promo} onChange={setPromo} />
                <Button type="submit" size="lg" className="w-full" loading={checkout.isPending && checkout.variables?.productId === p.id}>Get {p.duration_days} days</Button>
              </form>
            </Card>
          ))}
        </div>
      )}
      {checkout.isError && <Notice kind="error" className="mt-4">{(checkout.error as Error).message}</Notice>}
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
