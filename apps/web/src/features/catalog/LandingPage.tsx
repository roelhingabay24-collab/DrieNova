import { formatPrice } from '@drienova/shared';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { ButtonLink } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { Container } from '@/layouts/Layouts';
import { FAQS } from '@/features/legal/faqs';
import { FaqList } from '@/features/legal/FaqList';
import { FeatureAccordion, type Feature } from './FeatureAccordion';
import { HeroVideo } from './HeroVideo';
import { MarketReplay } from './MarketReplay';
import { HERO_LOOP } from './media';
import { MENTOR, PRINCIPLES } from './mentor';
import { courseStats, formatRunTime, usePlans, useCourses, type CourseCard } from './queries';
import { SectionNav, type NavSection } from './SectionNav';
import { useWall, WallOfLove } from './WallOfLove';

/*
  Landing page (2026-12-19). TradingView-style presentation: pure black, oversized type, grey supporting
  text, thin lines, large two-column feature panels. Material: the owner's building image in the hero
  (AI-generated, kept by the owner's decision 2026-12-19; no people), code-rendered trading-plan art,
  screenshots of the real member app on sample data, the illustrative market replay and example entry.
  No other generated imagery, no decorative icons, glow or glass, no invented numbers or testimonials.
  Positioning (owner, 2026-12-19): recorded video tutorials only. The journal and the community are switched off.
  No coaching or mentorship wording, and no community section (the member community is switched off).
*/


const steps = [
  { title: 'Request an invitation', body: 'Tell us about your experience and what you want to learn.' },
  { title: 'Get your invitation', body: 'If it is a fit, we send you personal sign-up details.' },
  { title: 'Choose and pay', body: 'Pick a course or membership. Pay by bank transfer or QR; no card, no auto-renew.' },
  { title: 'Start learning', body: 'Access opens as soon as your payment is confirmed.' },
];

function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[13px] font-medium text-accent-text', className)}>{children}</p>;
}

/** Large display heading with grey supporting text, left-aligned or centred like a product page. */
function SectionHead({ id, eyebrow, title, children, center = false }: { id: string; eyebrow?: string; title: ReactNode; children?: ReactNode; center?: boolean }) {
  return (
    <div className={center ? 'mx-auto max-w-4xl text-center' : 'max-w-3xl'}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 id={id} className="font-display motion-reveal mt-4 text-[2.5rem] font-semibold leading-[0.95] sm:text-6xl lg:text-[4.25rem]">{title}</h2>
      {children && <p className={cn('mt-6 text-[17px] leading-relaxed text-muted sm:text-lg', center ? 'mx-auto max-w-2xl' : 'max-w-2xl')}>{children}</p>}
    </div>
  );
}

function PrimaryCta({ size = 'lg' }: { size?: 'lg' | 'md' }) {
  const { userId } = useAuth();
  return userId
    ? <ButtonLink to="/dashboard" size={size} className="nudge-arrow">Open the app <ArrowRight aria-hidden className="size-4" /></ButtonLink>
    : <ButtonLink to="/apply" size={size} className="nudge-arrow">Request invitation <ArrowRight aria-hidden className="size-4" /></ButtonLink>;
}

/** A screenshot of the real member app (sample data). */
function Shot({ name, alt, className }: { name: string; alt: string; className?: string }) {
  return (
    <img src={`/media/product/${name}-1600.webp`} alt={alt} width={1600} height={1000} loading="lazy" decoding="async"
      className={cn('w-full rounded-lg border border-line bg-surface shadow-2xl shadow-black/40', className)} />
  );
}

/** The owner's building image, monochrome. Decorative: the words around it carry the meaning. */
function Towers() {
  return (
    <img src="/media/photo/towers-1600.webp" srcSet="/media/photo/towers-800.webp 800w, /media/photo/towers-1600.webp 1600w" sizes="100vw"
      alt="" width={1600} height={1068} decoding="async" fetchPriority="high"
      className="photo-settle size-full object-cover brightness-[0.36]" />
  );
}

/**
 * The hero's backdrop. With an owner-supplied, licensed clip (media.ts) it plays muted and can be paused;
 * it never autoplays with reduced motion. Without one, the building image settles in once.
 */
function CinematicBackdrop() {
  const video = useRef<HTMLVideoElement>(null);
  const [reduce] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [paused, setPaused] = useState(reduce);
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { void v.play().catch(() => undefined); setPaused(false); } else { v.pause(); setPaused(true); }
  };
  return (
    <>
      <div aria-hidden className="absolute inset-0 -z-10">
        {HERO_LOOP ? (
          <video ref={video} src={HERO_LOOP} poster="/media/photo/towers-1600.webp" muted loop playsInline autoPlay={!reduce} preload="metadata"
            className="size-full object-cover brightness-[0.38]" />
        ) : (
          <Towers />
        )}
        {/* Scrim: keeps the headline and copy on a dark ground whatever the image does. */}
        <div className="absolute inset-0 bg-[linear-gradient(to_top,#000_0%,rgb(0_0_0/0.7)_35%,rgb(0_0_0/0.25)_75%,rgb(0_0_0/0.45)_100%)]" />
      </div>
      {HERO_LOOP && (
        <button type="button" onClick={toggle} aria-label={paused ? 'Play background video' : 'Pause background video'}
          className="absolute right-4 bottom-4 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white pointer-coarse:size-11">
          <span key={paused ? 'play' : 'pause'} className="motion-pop inline-flex">{paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}</span>
        </button>
      )}
    </>
  );
}

function Hero() {
  return (
    // Always dark, whatever the theme: white type over the building image.
    <section aria-labelledby="hero-title" className="dark">
      <div className="landing-noir relative isolate overflow-hidden border-b border-line text-ink lg:flex lg:min-h-[calc(100svh-3.5rem)] lg:items-end">
        <CinematicBackdrop />
        {/* Three grid items: on mobile headline, video, then copy, so the video is on the first screen. */}
        <Container className="grid w-full gap-x-16 gap-y-10 pt-14 pb-14 md:pt-24 md:pb-20 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:grid-rows-[auto_auto] lg:gap-y-8">
          <div className="lg:col-start-1 lg:row-start-1 lg:self-end">
            <p className="motion-rise text-[13px] font-medium text-white/75">Trading education · Video tutorials</p>
            <h1 id="hero-title" className="mt-5">
              <span className="font-display block text-[clamp(4.5rem,16vw,9.5rem)] font-semibold uppercase leading-[0.82] tracking-[-0.04em] text-white">
                <span className="reveal-line"><span>Fear</span></span>
                <span className="reveal-line" style={{ ['--i' as string]: 1 }}><span>not.</span></span>
              </span>
              <span className="font-display motion-rise mt-6 block text-2xl font-semibold leading-tight text-white/90 sm:text-3xl" style={{ ['--i' as string]: 3 }}>
                Learn the setup. <span className="text-white/60">Understand the why.</span>
              </span>
            </h1>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-end">
            <HeroVideo />
          </div>
          <div className="lg:col-start-1 lg:row-start-2 lg:self-start">
            <p className="motion-rise max-w-lg text-pretty text-[17px] leading-relaxed text-white/75" style={{ ['--i' as string]: 4 }}>
              Short video tutorials on price action, market structure and risk. Every lesson starts with where an
              idea is wrong. Learn at your own pace; every trading decision stays yours.
            </p>
            <div className="motion-rise mt-8 flex flex-wrap items-center gap-3" style={{ ['--i' as string]: 5 }}>
              <PrimaryCta />
              <ButtonLink to="/courses" size="lg" variant="secondary">Explore courses</ButtonLink>
            </div>
            <p className="mt-6 text-[13px] text-white/65">Prices in pesos · Bank transfer or QR · Education, never signals</p>
          </div>
        </Container>
      </div>
    </section>
  );
}

function ShotPreview({ name, alt }: { name: string; alt: string }) {
  return (
    <figure>
      <Shot name={name} alt={alt} />
      <figcaption className="mt-3 text-xs text-muted">The member app, shown with sample data.</figcaption>
    </figure>
  );
}

const education: Feature[] = [
  { id: 'courses', title: 'Video tutorials', preview: <ShotPreview name="courses" alt="The member app’s course library with progress for each course." />,
    body: 'Short lessons on price action, market structure and risk: one idea and one chart each. Watch at your own pace; your progress is saved, and preview lessons are free.' },
  { id: 'videos', title: 'Video library', preview: <ShotPreview name="videos" alt="The member app’s video library: recorded tutorials and market reviews, filtered by topic." />,
    body: 'Recorded tutorials, strategies and market reviews beyond the courses, filed by topic and added as they are recorded.' },
  { id: 'charts', title: 'Chart library', preview: <ShotPreview name="charts" alt="The member app’s chart library: annotated charts filtered by setup and timeframe." />,
    body: 'Annotated charts from the lessons, filed by setup and timeframe, so you can study the same pattern across markets.' },
  { id: 'progress', title: 'Your progress', preview: <ShotPreview name="dashboard" alt="The member home: courses in progress and membership status." />,
    body: 'One home for where you are: the next lesson, your certificates, and when your membership ends. No auto-renew, ever.' },
];

function EducationSection() {
  return (
    <section id="education" aria-labelledby="education-title" className="py-24 sm:py-36">
      <Container>
        <SectionHead id="education-title" eyebrow="Education" title="Learn trading, one lesson at a time." center>
          Video tutorials that teach one idea at a time, each shown on a real chart: the setup, where it is
          wrong, and what to look for next time.
        </SectionHead>
        <div className="mt-16 sm:mt-20"><FeatureAccordion items={education} label="What members get" /></div>
      </Container>
    </section>
  );
}

function IctSection() {
  return (
    <section id="ict" aria-labelledby="ict-title" className="border-t border-line py-24 sm:py-36">
      <Container>
        <SectionHead id="ict-title" eyebrow="ICT concepts" title="Read the market in sequence." center>
          Where liquidity rests, how it is taken, what confirms the shift, and where the idea is wrong. Watch it
          unfold one candle at a time, or press any step to jump to it.
        </SectionHead>
        <div className="mt-16 sm:mt-20"><MarketReplay /></div>
      </Container>
    </section>
  );
}

function CourseRow({ course }: { course: CourseCard }) {
  const stats = courseStats(course.chapters);
  const run = formatRunTime(stats.seconds);
  const facts = [stats.lessons > 0 ? `${stats.lessons} ${stats.lessons === 1 ? 'lesson' : 'lessons'}` : 'Video course', run, stats.previews > 0 ? 'Free preview' : null].filter(Boolean);
  return (
    <li className="motion-reveal border-b border-line">
      <Link to={`/courses/${course.slug}`} className="group grid items-center gap-5 py-7 sm:grid-cols-[15rem_minmax(0,1fr)_auto] sm:gap-10">
        <div className="aspect-[16/9] overflow-hidden rounded-md border border-line">
          <CourseCover slug={course.slug} className="hover-zoom" />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-2xl font-semibold sm:text-3xl">{course.title}</h3>
          <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-muted">{course.summary}</p>
          <p className="mt-2 text-[13px] text-muted">{facts.join(' · ')}</p>
        </div>
        <p className="flex items-center gap-3 text-lg font-semibold tabular">
          {formatPrice(course.price_minor)}
          <ArrowRight aria-hidden className="size-4 text-muted transition-[color,translate] duration-200 group-hover:translate-x-1 group-hover:text-ink" />
        </p>
      </Link>
    </li>
  );
}

function CoursesSection() {
  const courses = useCourses();
  const list = courses.data?.slice(0, 4) ?? [];
  return (
    <section id="courses" aria-labelledby="courses-title" className="border-t border-line py-24 sm:py-36">
      <Container>
        <div className="flex items-end justify-between gap-6">
          <SectionHead id="courses-title" eyebrow="Courses" title="Start with the fundamentals.">
            Buy once, with no end date. Short lessons, one idea and one chart each. Preview lessons are free.
          </SectionHead>
          <Link to="/courses" className="nudge-arrow hidden shrink-0 items-center gap-1 text-sm font-medium text-accent-text hover:underline sm:inline-flex">All courses <ArrowRight aria-hidden className="size-4" /></Link>
        </div>
        {courses.isPending && courses.fetchStatus !== 'idle' ? (
          <div className="mt-14 space-y-4">{[0, 1].map((i) => <Skeleton key={i} className="h-32" />)}</div>
        ) : list.length > 0 ? (
          <ul className="mt-14 border-t border-line">{list.map((c) => <CourseRow key={c.id} course={c} />)}</ul>
        ) : (
          <p className="mt-14 text-muted">The first courses are being recorded.</p>
        )}
      </Container>
    </section>
  );
}

/** The lifestyle moment: a statement set large, then the photograph and the principles behind it. */
function ProcessSection() {
  return (
    <section id="process" aria-labelledby="process-title" className="overflow-hidden border-t border-line">
      <Container className="pt-24 sm:pt-36">
        <Eyebrow>Our approach</Eyebrow>
        <h2 id="process-title" className="font-display motion-reveal mt-5 text-[clamp(3rem,11vw,9rem)] font-semibold uppercase leading-[0.84] tracking-[-0.04em]">
          Trust the<br />process.
        </h2>
      </Container>
      <div className="mt-16 grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <figure className="flex flex-col justify-center border-y border-line bg-surface px-4 py-10 sm:px-10 lg:border-r lg:py-16">
          <div aria-hidden className="journal-plate mx-auto aspect-[7/9] w-full max-w-md rounded-lg border border-line shadow-2xl shadow-black/40 lg:max-w-lg" />
          <figcaption className="mx-auto mt-4 max-w-md text-xs text-muted lg:max-w-lg">A trading plan, written before the trade. Example notes, for illustration.</figcaption>
        </figure>
        <div className="flex flex-col justify-center px-4 py-16 sm:px-6 lg:px-16 lg:py-20">
          <p className="font-display text-3xl font-semibold leading-tight sm:text-4xl">Patience is a position.</p>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted">
            Short lessons, one idea at a time. A plan written before the trade. A stop set before the entry and
            never widened. Nothing here is a shortcut, and nothing here is a signal.
          </p>
          <dl className="mt-10 max-w-md border-t border-line">
            {PRINCIPLES.map((p) => (
              <div key={p.title} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[9rem_1fr] sm:gap-6">
                <dt className="text-sm font-semibold">{p.title}</dt>
                <dd className="text-sm leading-relaxed text-muted">{p.body}</dd>
              </div>
            ))}
          </dl>
          <MentorNote />
        </div>
      </div>
    </section>
  );
}

/** The instructor, once named in mentor.ts: photo or initials, role and a factual bio. Hidden while unnamed. */
function MentorNote() {
  if (!MENTOR.name) return null;
  const initials = MENTOR.name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="mt-12 border-t border-line pt-8">
      <div className="flex items-center gap-4">
        {MENTOR.photo
          ? <img src={MENTOR.photo} alt={MENTOR.name} width={56} height={56} className="size-14 rounded-full object-cover grayscale" />
          : <span aria-hidden className="inline-flex size-14 items-center justify-center rounded-full bg-surface-2 font-semibold">{initials}</span>}
        <div>
          <p className="font-semibold">{MENTOR.name}</p>
          <p className="text-sm text-muted">{MENTOR.role}</p>
        </div>
      </div>
      {MENTOR.bio.map((p) => <p key={p} className="mt-4 text-[15px] leading-relaxed text-muted">{p}</p>)}
    </div>
  );
}

function MembershipSection() {
  const plans = usePlans();
  const plan = plans.data?.[0];
  return (
    <section id="membership" aria-labelledby="membership-title" className="border-t border-line bg-chart-bg py-24 text-chart-ink sm:py-36 dark:bg-surface">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-2xl">
            <p className="text-[13px] font-medium text-chart-accent">Membership</p>
            <h2 id="membership-title" className="font-display mt-4 text-[2.5rem] font-semibold leading-[0.95] sm:text-6xl">Every tutorial, every chart, one membership.</h2>
            <ul className="mt-10 grid gap-x-8 gap-y-3 text-[15px] text-chart-muted sm:grid-cols-2">
              {['Membership video tutorials', 'The video library and chart library', 'Courses included in the plan', 'Certificates as you finish courses', 'No auto-renew: you choose when to extend', 'Pay by bank transfer or QR'].map((t) => (
                <li key={t} className="border-t border-white/10 pt-3">{t}</li>
              ))}
            </ul>
          </div>
          <div className="border-t border-white/15 pt-6 lg:min-w-80 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
            {plan ? (
              <>
                <p className="text-sm text-chart-muted">{plan.name}</p>
                <p className="font-display mt-1 text-6xl font-semibold tabular text-white sm:text-7xl">{formatPrice(plan.price_minor)}</p>
                <p className="mt-1 text-sm text-chart-muted">for {plan.duration_days} days</p>
              </>
            ) : (
              <p className="text-sm text-chart-muted">Plans are announced soon.</p>
            )}
            <ButtonLink to="/pricing" size="lg" className="nudge-arrow mt-6 w-full">See membership <ArrowRight aria-hidden className="size-4" /></ButtonLink>
            <p className="mt-3 text-xs text-chart-text">For invited members. Access opens once your payment is confirmed.</p>
          </div>
        </div>
        <h3 className="font-display mt-24 text-2xl font-semibold sm:text-3xl">From request to first lesson</h3>
        <ol className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="motion-reveal border-t border-white/25 pt-5" style={{ ['--i' as string]: i }}>
              <span className="font-mono text-xs text-chart-text">{String(i + 1).padStart(2, '0')}</span>
              <p className="mt-3 font-semibold text-chart-ink">{s.title}</p>
              <p className="mt-2 text-[15px] leading-relaxed text-chart-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="border-t border-line py-24 sm:py-36">
      <Container className="grid gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div>
          <SectionHead id="faq-title" eyebrow="Questions" title="Before you apply" />
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <PrimaryCta size="md" />
            <Link to="/faq" className="nudge-arrow inline-flex items-center gap-1 text-sm font-medium text-accent-text hover:underline">All questions <ArrowRight aria-hidden className="size-4" /></Link>
          </div>
        </div>
        <FaqList items={FAQS.filter((f) => f.landing)} />
      </Container>
    </section>
  );
}

export function LandingPage() {
  const wall = useWall();
  const hasStories = (wall.data?.length ?? 0) > 0;
  const sections = useMemo<NavSection[]>(() => [
    { id: 'education', label: 'Education' },
    { id: 'ict', label: 'ICT concepts' },
    { id: 'courses', label: 'Courses' },
    { id: 'process', label: 'Approach' },
    ...(hasStories ? [{ id: 'stories', label: 'Stories' }] : []),
    { id: 'membership', label: 'Membership' },
    { id: 'faq', label: 'FAQ' },
  ], [hasStories]);
  return (
    <>
      <Hero />
      <SectionNav sections={sections} />
      <EducationSection />
      <IctSection />
      <CoursesSection />
      <ProcessSection />
      <WallOfLove id="stories" />
      <MembershipSection />
      <FaqSection />
    </>
  );
}
