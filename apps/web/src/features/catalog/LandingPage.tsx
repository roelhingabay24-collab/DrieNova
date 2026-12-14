import type { TradePost } from '@drienova/shared';
import { formatPrice } from '@drienova/shared';
import { ArrowRight, BookOpen, Check, MessagesSquare, NotebookPen, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { Container } from '@/layouts/Layouts';
import { TradeTicket } from '@/features/trades/TradeTicket';
import { CourseCard } from './CourseCard';
import { HeroVideo } from './HeroVideo';
import { MENTOR, PRINCIPLES } from './mentor';
import { usePlans, useCourses } from './queries';

const DAY = 86_400_000;

// ILLUSTRATION ONLY. The journal entry and its prices are labelled as an example on the page; they are
// not a recommendation, a result, or market data.
const exampleTrade: TradePost = {
  id: 'example', instrument: 'EUR/USD', direction: 'long', timeframe: '4H',
  entry_price: '1.0842', target_prices: ['1.0905', '1.0960'], stop_price: '1.0798',
  rationale: 'Price swept the Asian-session low, then reclaimed the range. I entered on the retest; the idea is wrong below the sweep.',
  chart_path: null, status: 'open', published_at: new Date(Date.now() - 6 * DAY).toISOString(),
  expires_at: new Date(Date.now() + 24 * DAY).toISOString(), created_at: new Date().toISOString(),
};

const anatomy = [
  { term: 'Entry', body: 'Where the idea started, and what had to happen first.' },
  { term: 'Targets', body: 'Where profit was planned, nearest first. Partial exits are named, not implied.' },
  { term: 'Stop', body: 'Where the idea is wrong. Set before entry and never widened afterwards.' },
  { term: 'The why', body: 'One paragraph on the setup, in the same words the courses use.' },
  { term: 'Updates', body: 'Moved stops, corrections and the outcome are added below. The original is never edited.' },
];

const pillars = [
  { icon: BookOpen, title: 'Courses', body: 'Structured video courses on price action, market structure and risk. Short lessons, one idea and one chart each.' },
  { icon: NotebookPen, title: 'Trading journal', body: 'The mentor’s own journal and market observations: the setup, where it is wrong, and what happened. Wins and losses alike.' },
  { icon: UserRound, title: 'Mentorship', body: 'Guidance from a practising trader, as your plan describes: questions answered and habits built, at your pace.' },
  { icon: MessagesSquare, title: 'Private community', body: 'A small, moderated group of members learning the same way. No selling, no signals, no noise.' },
];

const steps = [
  { title: 'Request an invitation', body: 'Tell us about your experience and what you want to learn.' },
  { title: 'Receive your link', body: 'If it is a fit, we email a personal invitation link.' },
  { title: 'Choose and pay', body: 'Pick a course or membership. Pay by bank transfer or QR; no card, no auto-renew.' },
  { title: 'Start learning', body: 'Access opens as soon as your payment is confirmed.' },
];

const faqs = [
  { q: 'Who is DrieNova for?', a: 'Traders in the Philippines who want to understand price action and risk properly, from beginners with the basics to traders who want structure and accountability.' },
  { q: 'Why is membership by invitation?', a: 'To keep the community small and focused, and to make sure the mentor can stay reachable. Every request is read by a person.' },
  { q: 'Is this financial advice or a signal service?', a: 'No. DrieNova is education. Journal entries show the mentor’s own reasoning for learning, not instructions to copy. We do not manage money, hold funds, or promise returns.' },
  { q: 'How do I pay?', a: 'By direct bank or e-wallet transfer to the accounts shown at checkout, including their QR codes. You upload your receipt, and access opens once the payment is verified. Nothing is charged automatically.' },
  { q: 'Can I get a refund?', a: 'Payments are not refundable for change of mind once access is given, but refunds or other remedies apply in cases such as duplicate payments or services not delivered. See the payment and refund policy.', link: { to: '/legal/payments', label: 'Payment and refund policy' } },
  { q: 'Do you recommend brokers?', a: 'No. You choose your own broker and should check that it is allowed to operate where you live. Any paid relationship with a platform is disclosed where it is mentioned.' },
];

function SectionHead({ id, eyebrow, title, children }: { id: string; eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="max-w-2xl">
      {eyebrow && <p className="text-[13px] font-medium text-accent-text">{eyebrow}</p>}
      <h2 id={id} className="font-display mt-3 text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
      {children && <p className="mt-3 text-[17px] leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

function PrimaryCta({ size = 'lg' }: { size?: 'lg' | 'md' }) {
  const { userId } = useAuth();
  return userId
    ? <ButtonLink to="/dashboard" size={size} className="nudge-arrow">Open the app <ArrowRight aria-hidden className="size-4" /></ButtonLink>
    : <ButtonLink to="/apply" size={size} className="nudge-arrow">Request an invitation <ArrowRight aria-hidden className="size-4" /></ButtonLink>;
}

function MentorSection() {
  const initials = (MENTOR.name ?? 'DN').split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return (
    <section aria-labelledby="mentor" className="border-y border-line bg-surface py-20">
      <Container className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <div>
          <SectionHead id="mentor" eyebrow="Your mentor" title={MENTOR.name ? `Learn with ${MENTOR.name}` : 'Taught by a practising trader'}>
            {MENTOR.name ? undefined : 'Every course, journal entry and answer comes from someone who trades the same way they teach.'}
          </SectionHead>
          {MENTOR.name && (
            <div className="mt-6 flex items-center gap-4">
              {MENTOR.photo
                ? <img src={MENTOR.photo} alt={MENTOR.name} width={64} height={64} className="size-16 rounded-full object-cover ring-1 ring-line" />
                : <span aria-hidden className="inline-flex size-16 items-center justify-center rounded-full bg-accent-soft text-lg font-semibold text-accent-text">{initials}</span>}
              <div>
                <p className="font-semibold">{MENTOR.name}</p>
                <p className="text-sm text-muted">{MENTOR.role}</p>
              </div>
            </div>
          )}
          {MENTOR.bio.map((p) => <p key={p} className="mt-4 max-w-xl leading-relaxed text-muted">{p}</p>)}
        </div>
        <dl className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
          {PRINCIPLES.map((p, i) => (
            <div key={p.title} className="motion-reveal bg-surface p-6" style={{ ['--i' as string]: i }}>
              <dt className="font-semibold">{p.title}</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-muted">{p.body}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}

function MembershipBand() {
  const plans = usePlans();
  const plan = plans.data?.[0];
  return (
    <section aria-labelledby="membership" className="border-y border-line bg-chart-bg text-chart-ink dark:bg-surface">
      <Container className="grid gap-10 py-20 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="max-w-2xl">
          <p className="text-[13px] font-medium text-chart-accent">Membership</p>
          <h2 id="membership" className="font-display mt-3 text-3xl font-semibold sm:text-4xl">The journal, the community and the courses, together.</h2>
          <ul className="mt-6 grid gap-2.5 text-[15px] text-chart-muted sm:grid-cols-2">
            {['New journal entries on market days', 'Every outcome posted, wins and losses', 'Private member community', 'Courses included in the plan', 'No auto-renew: you choose when to extend', 'Pay by bank transfer or QR'].map((t) => (
              <li key={t} className="flex gap-2.5"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-chart-up-text" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 lg:min-w-80">
          {plan ? (
            <>
              <p className="text-sm text-chart-muted">{plan.name}</p>
              <p className="font-display mt-1 text-5xl font-semibold tabular text-white">{formatPrice(plan.price_minor)}</p>
              <p className="mt-1 text-sm text-chart-muted">for {plan.duration_days} days</p>
            </>
          ) : (
            <p className="text-sm text-chart-muted">Plans are announced soon.</p>
          )}
          <ButtonLink to="/pricing" size="lg" className="nudge-arrow mt-5 w-full">See membership <ArrowRight aria-hidden className="size-4" /></ButtonLink>
          <p className="mt-3 text-xs text-chart-text">For invited members. Access opens once your payment is confirmed.</p>
        </div>
      </Container>
    </section>
  );
}

export function LandingPage() {
  const courses = useCourses();
  const list = courses.data?.slice(0, 3) ?? [];
  return (
    <>
      <section className="border-b border-line">
        {/* Three grid items: on mobile they stack headline, video, then copy, so the video is on the first screen;
            on desktop the headline and copy share the left column and the video spans the right. */}
        <Container className="grid gap-x-14 gap-y-8 py-10 md:py-20 lg:grid-cols-2 lg:grid-rows-[auto_auto] lg:gap-y-6">
          <div className="lg:col-start-1 lg:row-start-1 lg:self-end">
            <p className="motion-rise flex items-center gap-2 text-[13px] font-medium text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-long" /> Private trading mentorship · By invitation
            </p>
            <h1 className="font-display motion-rise mt-4 text-balance text-[2.4rem] font-semibold leading-[1.02] sm:text-[3.2rem] lg:text-[2.9rem] xl:text-[3.3rem]" style={{ ['--i' as string]: 1 }}>
              Learn the setup. Understand the why.
            </h1>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
            <HeroVideo />
          </div>
          <div className="lg:col-start-1 lg:row-start-2 lg:self-start">
            <p className="motion-rise max-w-lg text-pretty text-[17px] leading-relaxed text-muted" style={{ ['--i' as string]: 2 }}>
              A private mentorship community from the Philippines: video courses on price action and risk, the mentor’s own
              trading journal, and a small group of traders learning the same way.
            </p>
            <div className="motion-rise mt-7 flex flex-wrap items-center gap-3" style={{ ['--i' as string]: 3 }}>
              <PrimaryCta />
              <ButtonLink to="/courses" size="lg" variant="secondary">Explore the courses</ButtonLink>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
              {['Prices in pesos', 'Bank transfer or QR', 'Education, never signals'].map((t) => (
                <li key={t} className="flex items-center gap-1.5"><Check aria-hidden className="size-3.5 text-long" />{t}</li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <section aria-labelledby="includes" className="py-20">
        <Container>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            <SectionHead id="includes" eyebrow="What you get" title="Learn it, see it traded, then ask about it.">
              Four parts that work together, all inside one membership.
            </SectionHead>
            <ul className="divide-y divide-line border-y border-line">
              {pillars.map(({ icon: Icon, title, body }) => (
                <li key={title} className="motion-reveal grid gap-1.5 py-5 sm:grid-cols-[12rem_1fr] sm:gap-6">
                  <h3 className="flex items-center gap-2.5 font-semibold"><Icon aria-hidden className="size-4 shrink-0 text-accent-text" />{title}</h3>
                  <p className="text-[15px] leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <MentorSection />

      <section aria-labelledby="courses" className="py-20">
        <Container>
          <div className="mb-8 flex items-end justify-between gap-4">
            <SectionHead id="courses" eyebrow="Courses" title="Start with the fundamentals">
              Buy once and keep it. Short lessons, one idea and one chart each. Preview lessons are free.
            </SectionHead>
            <Link to="/courses" className="nudge-arrow hidden shrink-0 items-center gap-1 text-sm font-medium text-accent-text hover:underline sm:inline-flex">All courses <ArrowRight aria-hidden className="size-4" /></Link>
          </div>
          {courses.isPending && courses.fetchStatus !== 'idle' ? (
            <div className="grid gap-5 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80" />)}</div>
          ) : list.length > 0 ? (
            <div className={`grid gap-5 sm:grid-cols-2 ${list.length >= 3 ? 'lg:grid-cols-3' : 'lg:max-w-4xl'}`}>
              {list.map((c, i) => <CourseCard key={c.id} course={c} index={i} />)}
            </div>
          ) : (
            <p className="text-muted">The first courses are being recorded.</p>
          )}
        </Container>
      </section>

      <section aria-labelledby="anatomy" className="border-y border-line bg-surface py-20">
        <Container className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-center">
          <div>
            <SectionHead id="anatomy" eyebrow="The trading journal" title="Every entry answers one question first: where is the idea wrong?" />
            <dl className="mt-8 divide-y divide-line border-y border-line">
              {anatomy.map(({ term, body }) => (
                <div key={term} className="motion-reveal grid gap-1 py-4 sm:grid-cols-[8rem_1fr] sm:gap-6">
                  <dt className="font-mono text-sm font-semibold">{term}</dt>
                  <dd className="text-[15px] leading-relaxed text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="motion-reveal">
            <TradeTicket trade={exampleTrade} example />
            <p className="mt-3 text-center text-xs text-muted">Example journal entry, for illustration. Not a recommendation.</p>
          </div>
        </Container>
      </section>

      <section aria-labelledby="how" className="py-20">
        <Container>
          <SectionHead id="how" eyebrow="How it works" title="From request to first lesson" />
          <ol className="mt-10 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.title} className="motion-reveal bg-bg p-6" style={{ ['--i' as string]: i }}>
                <span className="font-mono text-xs text-muted">0{i + 1}</span>
                <h3 className="mt-3 font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <MembershipBand />

      <section aria-labelledby="faq" className="py-20">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <div>
            <SectionHead id="faq" eyebrow="Questions" title="Before you apply" />
            <div className="mt-8"><PrimaryCta size="md" /></div>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-4 font-medium [&::-webkit-details-marker]:hidden">
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" />
                  {f.q}
                </summary>
                <div className="pb-5 pl-7 text-[15px] leading-relaxed text-muted">
                  <p>{f.a}</p>
                  {f.link && <Link to={f.link.to} className="mt-2 inline-block font-medium text-accent-text hover:underline">{f.link.label}</Link>}
                </div>
              </details>
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
