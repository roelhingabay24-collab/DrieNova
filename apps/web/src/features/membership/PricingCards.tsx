import { formatPrice, type Plan } from '@drienova/shared';
import { BookOpen, CandlestickChart, Landmark, MessagesSquare, Minus, PlayCircle, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Badge, Notice } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import type { usePlans } from '../catalog/queries';
import { FaqList } from '../legal/FaqList';
import { FAQS } from '../legal/faqs';
import type { useCheckout } from '../checkout/useCheckout';

/** A collapsed "Have a promo code?" link that opens a code field. The code is checked on the server at checkout. */
export function PromoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="min-h-11 cursor-pointer text-sm font-medium text-accent-text underline-offset-4 hover:underline">Have a promo code?</button>;
  }
  return <TextField label="Promo code" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} autoCapitalize="characters" maxLength={32}
    hint="Applied on the next step. One code per order." />;
}

export type OfferPlan = ReturnType<typeof usePlans>['data'] extends (infer P)[] | undefined ? P : never;

/** What a plan gives, in the terms of DrieNova's own services. Items a plan lacks are listed as not included. */
function planFeatures(p: OfferPlan) {
  return [
    { icon: PlayCircle, title: 'Membership video library', detail: 'Every video marked for members, streamed privately', included: true },
    { icon: CandlestickChart, title: 'Mentor’s trading journal', detail: 'Published trade ideas with their levels and follow-up updates', included: p.includes_trade_feed },
    { icon: MessagesSquare, title: 'Private community', detail: 'Mentor posts you can comment on and ask about', included: p.includes_community },
    ...p.courseTitles.map((title) => ({ icon: BookOpen, title, detail: 'Course included while your membership is active', included: true })),
  ];
}

interface Savings { than: string; thanPrice: number; periods: number; total: number; amount: number }

/**
 * What the best-value plan saves against the costliest-per-day plan, in whole pesos-and-centavos (integer minor units):
 * the other plan bought enough times to cover the same days, minus this plan's price.
 */
export function planSavings(best: Pick<Plan, 'id' | 'price_minor' | 'duration_days'>, plans: Pick<Plan, 'id' | 'name' | 'price_minor' | 'duration_days'>[]): Savings | null {
  const others = plans.filter((p) => p.id !== best.id);
  if (others.length === 0) return null;
  const than = others.reduce((a, b) => (b.price_minor / b.duration_days > a.price_minor / a.duration_days ? b : a));
  const periods = Math.ceil(best.duration_days / than.duration_days);
  const total = periods * than.price_minor;
  const amount = total - best.price_minor;
  return amount > 0 ? { than: than.name, thanPrice: than.price_minor, periods, total, amount } : null;
}

function PlanCard({ plan, best, savings, savingsRow, wide, renew, signedIn, checkout }: {
  plan: OfferPlan; best: boolean; savings: Savings | null; savingsRow: boolean; wide: boolean; renew: boolean; signedIn: boolean; checkout: ReturnType<typeof useCheckout>;
}) {
  const [promo, setPromo] = useState('');
  return (
    <li className={cn('relative rounded-xl border p-5 sm:p-7', best || wide ? 'border-accent/60 bg-surface shadow-[0_0_0_1px_var(--color-accent-soft),0_12px_40px_-12px_var(--color-accent-soft)]' : 'border-line bg-surface',
      wide ? 'grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]' : 'flex flex-col')}>
      {best && <Badge tone="accent" className="absolute top-5 right-5">Best value</Badge>}
      <div className="flex flex-col">
        <h3 className="font-display pr-24 text-2xl font-semibold wrap-anywhere">{plan.name}</h3>
        <p className="mt-2 text-sm text-muted wrap-anywhere">{plan.description || 'Learn alongside the mentor: lessons, live trade ideas and a members-only community.'}</p>
        {/* Every card keeps this row when one card has savings, so the prices line up. */}
        {savingsRow && (
          <p className="mt-6 flex h-6 items-center gap-2 text-sm">
            {savings && (
              <>
                <s className="text-muted tabular"><span className="sr-only">{savings.periods} payments of {savings.than} would cost </span>{formatPrice(savings.total)}</s>
                <Badge tone="long">Save {formatPrice(savings.amount)}</Badge>
              </>
            )}
          </p>
        )}
        <p className={cn('flex flex-wrap items-baseline gap-x-2', savingsRow ? 'mt-1' : 'mt-6')}>
          <span className="font-display text-5xl font-semibold tabular">{formatPrice(plan.price_minor)}</span>
          <span className="text-sm text-muted">/ {plan.duration_days} days</span>
        </p>
        <form className="mt-6 space-y-2" onSubmit={(e) => { e.preventDefault(); checkout.mutate({ kind: 'plan', productId: plan.id, promoCode: promo || undefined }); }}>
          <Button type="submit" size="lg" className="w-full" loading={checkout.isPending && checkout.variables?.productId === plan.id} disabled={checkout.isPending}>
            {!signedIn ? 'Sign in to join' : `${renew ? 'Renew' : 'Join'} for ${formatPrice(plan.price_minor)}`}
          </Button>
          {signedIn && <div className="text-center"><PromoField value={promo} onChange={setPromo} /></div>}
        </form>
        {signedIn
          ? <p className="mt-1 text-center text-[13px] text-muted">Your days start when we verify your transfer.</p>
          : <p className="mt-3 text-center text-[13px] text-muted">New here? <Link to="/apply" className="font-medium text-accent-text hover:underline">Request an invitation</Link></p>}
      </div>
      <div className={cn(wide ? 'md:border-l md:border-line md:pl-8' : 'mt-6 border-t border-line pt-6')}>
        <h4 className="text-sm font-semibold">What you get</h4>
        <ul className="mt-4 space-y-4">
          {planFeatures(plan).map(({ icon: Icon, title, detail, included }) => (
            <li key={title} className={cn('flex gap-3', !included && 'opacity-60')}>
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-md', included ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 text-muted')}>
                {included ? <Icon aria-hidden className="size-4" /> : <Minus aria-hidden className="size-4" />}
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-medium wrap-anywhere">{title}{!included && <span className="sr-only"> (not included)</span>}</span>
                <span className="block text-[13px] text-muted">{included ? detail : 'Not included in this plan'}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

/**
 * The plans someone can buy, as pricing cards, with the accounts they can pay into. Shared by the
 * public /pricing page and the member Membership page so the two never drift apart.
 */
export function PricingCards({ plans, renew = false, checkout, methods, title }: {
  plans: OfferPlan[];
  renew?: boolean;
  checkout: ReturnType<typeof useCheckout>;
  methods?: { id: string; label: string; kind: 'bank' | 'ewallet' }[];
  /** Shown as the panel heading; without it the heading is for screen readers only (the page has its own). */
  title?: string;
}) {
  const { userId } = useAuth();
  // "Best value" is a fact, not a sales label: the lowest price per day, shown only when plans differ.
  const rates = plans.map((p) => p.price_minor / p.duration_days);
  const lowest = Math.min(...rates);
  const bestId = plans.length > 1 && rates.filter((r) => r === lowest).length === 1 ? plans[rates.indexOf(lowest)]!.id : null;
  const wide = plans.length === 1;
  const best = plans.find((p) => p.id === bestId);
  const savings = best ? planSavings(best, plans) : null;
  return (
    <section aria-labelledby="offer" className="relative mb-8 overflow-hidden rounded-2xl border border-line bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,var(--color-accent-soft),transparent)] px-3 py-6 sm:p-8">
      {title ? (
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <h2 id="offer" className="font-display text-2xl font-semibold sm:text-3xl">{title}</h2>
          <p className="mt-2 text-sm text-muted">Pay once for each period by bank transfer or e-wallet. Nothing renews automatically, and nothing is charged to a card.</p>
        </div>
      ) : <h2 id="offer" className="sr-only">Membership plans</h2>}
      <ul className={cn( wide ? 'mx-auto max-w-4xl' : plans.length === 2 ? 'mx-auto grid max-w-4xl gap-5 md:grid-cols-2' : 'grid gap-5 md:grid-cols-2 xl:grid-cols-3')}>
        {plans.map((p) => <PlanCard key={p.id} plan={p} best={p.id === bestId} savings={p.id === bestId ? savings : null} savingsRow={Boolean(savings)} wide={wide} renew={renew} signedIn={Boolean(userId)} checkout={checkout} />)}
      </ul>
      {checkout.isError && <div className="mx-auto mt-4 max-w-4xl"><Notice kind="error">{(checkout.error as Error).message}</Notice></div>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px]">
        <span className="text-muted">{methods?.length ? 'Pay into' : 'Pay by bank transfer or e-wallet QR, verified by hand within one business day.'}</span>
        {methods?.length ? (
          <ul aria-label="Accepted payment accounts" className="flex flex-wrap justify-center gap-1.5">
            {methods.map((a) => (
              <li key={a.id}><Badge className="bg-surface-2">{a.kind === 'ewallet' ? <Smartphone aria-hidden className="size-3" /> : <Landmark aria-hidden className="size-3" />}{a.label}</Badge></li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

/** The payment and membership questions people ask before paying, under the pricing cards. */
export function PricingFaq() {
  return (
    <section aria-labelledby="pricing-faq" className="mt-10 max-w-3xl">
      <h2 id="pricing-faq" className="text-lg font-semibold">Questions before you pay</h2>
      <div className="mt-3"><FaqList items={FAQS.filter((f) => f.pricing)} /></div>
      <p className="mt-4 text-sm text-muted">More answers in the <Link to="/faq" className="font-medium text-accent-text hover:underline">FAQ</Link>.</p>
    </section>
  );
}
