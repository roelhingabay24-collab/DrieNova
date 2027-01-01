import { formatPrice } from '@drienova/shared';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { LANDING_WIDTH } from '@/layouts/Layouts';
import { FAQS } from '@/features/legal/faqs';
import { HeroFilm } from './HeroFilm';
import { LessonChart } from './LessonChart';
import { HERO_FILM } from './media';
import { PayoutSection } from './PayoutFan';
import { useCourses, planPrice, usePlans } from './queries';
import { WallOfLove } from './WallOfLove';

/*
  Landing page (owner-approved concept, 2026-12-22): one idea per screen, few words, no repeated explanations.
  Film, proof, one lesson, the library, the prices, three questions. Member stories join once some are approved.
  Material: licensed stock footage in the hero (docs/design/hero-film-sources.md; the building image is its fallback),
  the instructor's genuine Topstep cards (payouts.ts), an illustrative chart and a real app screenshot on sample data.
  No decorative icons, glow or glass, no invented numbers or testimonials.
  Positioning (owner, 2026-12-19): recorded video tutorials only. No coaching, journal or community wording.
*/

function Wide({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(LANDING_WIDTH, className)}>{children}</div>;
}

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-display motion-reveal text-[2.5rem] font-semibold leading-[0.98] tracking-[-0.035em] break-words sm:text-6xl lg:text-[4.25rem]">
      {children}
    </h2>
  );
}

function PrimaryCta({ className }: { className?: string }) {
  const { userId } = useAuth();
  return (
    <ButtonLink to={userId ? '/dashboard' : '/login'} size="lg" className={cn('min-h-13 rounded-[10px] px-7 text-[17px] font-semibold', className)}>
      {userId ? 'Open the app' : 'Get started'}
    </ButtonLink>
  );
}

/** The owner's building image, monochrome. Decorative, and shown only when the film is switched off. */
function Towers() {
  return (
    <img src="/media/photo/towers-1600.webp" srcSet="/media/photo/towers-800.webp 800w, /media/photo/towers-1600.webp 1600w" sizes="100vw"
      alt="" width={1600} height={1068} decoding="async" fetchPriority="high"
      className="photo-settle size-full object-cover brightness-[0.36]" />
  );
}

/** The brand moment: the film carries it, so the words stay few and still. Always dark, whatever the theme. */
function Hero() {
  return (
    <section aria-labelledby="hero-title" className="dark">
      <div className="landing-noir relative isolate flex min-h-svh items-end overflow-hidden text-ink">
        {HERO_FILM ? <HeroFilm film={HERO_FILM} /> : <div aria-hidden className="absolute inset-0 -z-10"><Towers /><div className="hero-film-scrim absolute inset-0" /></div>}
        <Wide className="flex flex-col gap-x-10 gap-y-7 pt-28 pb-16 lg:flex-row lg:items-end lg:justify-between lg:pb-18">
          <h1 id="hero-title" className="font-display -ml-[0.04em] text-[min(26vw,34svh)] font-semibold uppercase leading-[0.8] tracking-[-0.05em] text-white lg:text-[min(15vw,17rem)]">
            <span className="reveal-line"><span>Fear</span></span>{' '}
            <span className="reveal-line" style={{ ['--i' as string]: 1 }}><span>not.</span></span>
          </h1>
          <div className="motion-rise shrink-0 lg:w-[21rem]" style={{ ['--i' as string]: 4 }}>
            <p className="max-w-md text-pretty text-[19px] leading-[1.42] text-white lg:text-[21px]">
              Learn the setup. Understand the why. Trading, taught through video tutorials.
            </p>
            <PrimaryCta className="mt-6 w-full sm:w-auto" />
          </div>
        </Wide>
      </div>
    </section>
  );
}

const LESSON = [
  { title: 'The sweep', body: 'Price takes the stops under the lows, then closes back inside.' },
  { title: 'The shift', body: 'One strong candle breaks structure. Now there is a reason to look.' },
  { title: 'The entry', body: 'Wait for the return. The stop is set before the trade, never widened.' },
];

function LessonSection() {
  return (
    <section id="lesson" aria-labelledby="lesson-title" className="pt-10 pb-22 lg:pb-42">
      <Wide>
        <div className="flex flex-col gap-x-16 gap-y-5 lg:flex-row lg:items-end lg:justify-between">
          <Heading id="lesson-title">One idea.<br />One chart.</Heading>
          <p className="text-pretty text-[17px] leading-relaxed text-muted sm:max-w-md sm:text-[19px] lg:w-[24.5rem] lg:shrink-0">
            Every lesson shows a single setup on a real chart: why it forms, where you enter, and where it is wrong.
          </p>
        </div>
        <LessonChart className="mt-10 lg:mt-16" />
        <ol className="mt-9 grid gap-x-12 gap-y-7 md:grid-cols-3 lg:mt-13">
          {LESSON.map((s) => (
            <li key={s.title}>
              <h3 className="text-xl font-semibold tracking-[-0.015em] sm:text-[22px]">{s.title}</h3>
              <p className="mt-1.5 max-w-[22rem] text-[17px] leading-relaxed text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Wide>
    </section>
  );
}

function LibrarySection() {
  return (
    <section id="library" aria-labelledby="library-title" className="overflow-hidden bg-surface pt-22 lg:pt-36">
      <Wide>
        <div className="flex flex-col gap-x-16 gap-y-5 lg:flex-row lg:items-end lg:justify-between">
          <Heading id="library-title">Watch at your<br />own pace.</Heading>
          <p className="text-[17px] leading-relaxed text-muted sm:text-[19px] lg:w-[24.5rem] lg:shrink-0">The member app, shown with sample data.</p>
        </div>
        {/* Runs off the bottom of the section. Phones see the video list rather than the side menu. */}
        <div className="mt-9 h-[20.5rem] overflow-hidden rounded-t-2xl border border-b-0 border-line sm:h-[26rem] lg:mt-16 lg:h-[35rem]">
          <img src="/media/product/videos-1600.webp" alt="The member app’s video library: recorded tutorials and market reviews, filtered by topic."
            width={1600} height={1000} loading="lazy" decoding="async"
            className="w-[54rem] max-w-none -translate-x-44 sm:w-full sm:translate-x-0" />
        </div>
      </Wide>
    </section>
  );
}

const MAX_COURSES = 4;

function PriceRow({ to, name, body, price, terms }: { to: string; name: string; body: string; price: string; terms: string }) {
  return (
    <li className="border-t border-line">
      <Link to={to} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_13rem] lg:gap-x-10 lg:py-8">
        <h3 className="font-display text-[22px] font-semibold tracking-[-0.025em] underline-offset-4 group-hover:underline lg:text-[2rem]">{name}</h3>
        <p className="col-span-2 row-start-2 text-pretty text-muted lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:text-lg">{body}</p>
        <p className="col-start-2 row-start-1 text-right lg:col-start-3">
          <span className="font-display tabular block text-[26px] font-semibold leading-tight tracking-[-0.03em] lg:text-[2.75rem]">{price}</span>
          <span className="block text-[15px] text-muted">{terms}</span>
        </p>
      </Link>
    </li>
  );
}

/** Every price in one list, straight from the database. Paper-light in both themes, so it stands apart. */
function PricesSection() {
  const plans = usePlans();
  const courses = useCourses();
  const loading = [plans, courses].some((q) => q.isPending && q.fetchStatus !== 'idle');
  const all = courses.data ?? [];
  const empty = !loading && all.length === 0 && !plans.data?.length;
  return (
    <section id="prices" aria-labelledby="prices-title" className="landing-paper py-22 lg:py-36">
      <Wide>
        <Heading id="prices-title">Pick a course,<br />or become a member.</Heading>
        {loading ? (
          <div className="mt-9 space-y-4 lg:mt-16">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        ) : empty ? (
          <p className="mt-9 text-lg text-muted lg:mt-16">Courses and plans are announced soon.</p>
        ) : (
          <ul className="mt-9 border-b border-line lg:mt-16">
            {plans.data?.map((p) => (
              <PriceRow key={p.id} to="/pricing" name={p.name} body="Membership video tutorials, the video library and the chart library."
                price={formatPrice(planPrice(p))} terms={p.sale ? `for ${p.duration_days} days, normally ${formatPrice(p.price_minor)}` : `for ${p.duration_days} days`} />
            ))}
            {all.slice(0, MAX_COURSES).map((c) => (
              <PriceRow key={c.id} to={`/courses/${c.slug}`} name={c.title} body={c.summary} price={formatPrice(c.price_minor)} terms="one payment" />
            ))}
          </ul>
        )}
        <div className="mt-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-[17px] text-muted lg:text-lg">
            Pay by bank transfer or QR. Nothing renews by itself.
            {all.length > MAX_COURSES && <>{' '}<Link to="/courses" className="font-medium text-accent-text underline underline-offset-4">See all courses</Link></>}
          </p>
          <PrimaryCta className="w-full shrink-0 sm:w-auto sm:self-start lg:self-auto" />
        </div>
      </Wide>
    </section>
  );
}

function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="py-22 lg:py-36">
      <Wide className="grid gap-x-22 gap-y-10 lg:grid-cols-2">
        <div>
          <Heading id="faq-title">Before<br />you join</Heading>
          <Link to="/faq" className="nudge-arrow mt-7 inline-flex min-h-11 items-center gap-1.5 text-[17px] font-medium text-accent-text hover:underline">All questions <ArrowRight aria-hidden className="size-4" /></Link>
        </div>
        <dl>
          {FAQS.flatMap((f) => (f.landing ? [f.landing] : [])).map((f) => (
            <div key={f.q} className="border-t border-line py-6">
              <dt className="text-xl font-semibold tracking-[-0.01em]">{f.q}</dt>
              <dd className="mt-2 text-pretty text-[17px] leading-relaxed text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </Wide>
    </section>
  );
}

export function LandingPage() {
  return (
    <>
      <Hero />
      <PayoutSection />
      <LessonSection />
      <LibrarySection />
      <PricesSection />
      <WallOfLove id="stories" />
      <FaqSection />
    </>
  );
}
