import { cn } from '@/lib/cn';
import { LANDING_WIDTH } from '@/layouts/Layouts';
import { cardImage, formatUsd, PAYOUTS, type Payout } from './payouts';

/** The largest payout in front, the next two behind it. */
const [top, left, right] = [...PAYOUTS].sort((a, b) => b.usd - a.usd) as [Payout, Payout, Payout];

function Card({ p, side }: { p: Payout; side?: 'left' | 'right' }) {
  return (
    <img src={cardImage(p, 960)} srcSet={`${cardImage(p, 480)} 480w, ${cardImage(p, 960)} 960w`} sizes="(min-width: 1024px) 30rem, 74vw"
      alt={side ? '' : `Topstep Proof of Payout card: ${formatUsd(p.usd)}, issued to @Driezyyy.`}
      width={960} height={960} loading="lazy" decoding="async" draggable={false} data-side={side}
      className={cn('fan-card aspect-square rounded-[1.35rem]', !side && 'shadow-2xl shadow-black')} />
  );
}

/**
 * The instructor's largest payout, with the real card as the proof. Always dark, like the hero: the cards are dark
 * artwork. No list or small print under it (owner, 2026-12-22).
 */
export function PayoutSection() {
  return (
    <section id="payouts" aria-labelledby="payouts-title" className="dark">
      <div className="landing-noir overflow-hidden py-22 text-ink lg:py-36">
        <div className={cn(LANDING_WIDTH, 'grid items-center gap-x-[4.5rem] gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,37.5rem)]')}>
          <div>
            <h2 id="payouts-title" className="font-display tabular -ml-[0.04em] text-[min(25.5vw,11rem)] font-semibold leading-[0.86] tracking-[-0.055em] text-gold lg:text-[clamp(6rem,11.9vw,10.75rem)]">
              <span className="sr-only">Largest payout so far: </span>{formatUsd(top.usd)}
            </h2>
            <p className="mt-6 max-w-[25em] text-pretty text-lg leading-relaxed text-muted lg:mt-8 lg:text-[21px]">
              Largest payout so far. Paid by Topstep to @Driezyyy, the instructor.
            </p>
          </div>
          <div className="payout-fan">
            <Card p={left} side="left" />
            <Card p={right} side="right" />
            <Card p={top} />
          </div>
        </div>
      </div>
    </section>
  );
}
