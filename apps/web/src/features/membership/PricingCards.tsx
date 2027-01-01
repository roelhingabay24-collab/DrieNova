import { formatDateTime, formatPrice, type Plan } from '@drienova/shared';
import { Check, Landmark, Minus, Smartphone } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Badge, Notice } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { planPrice, type usePlans } from '../catalog/queries';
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
    { title: 'New videos every day', detail: 'Follow trading strategies step by step with chart tutorials.', included: true },
    { title: 'Risk management lessons', detail: 'Learn how to size a position, set a stop and plan an exit.', included: true },
    { title: 'Membership video library', detail: 'Every video marked for members, streamed privately', included: true },
    { title: 'Chart library', detail: 'Annotated charts from the lessons, by setup and timeframe', included: true },
    { title: 'Trading questions', detail: 'Test yourself, and see why each answer is right', included: true },
    ...p.courseTitles.map((title) => ({ title, detail: 'Course included while your membership is active', included: true })),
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

/** When a sale price ends. A date, never a countdown. */
export function SaleEnds({ plan, className }: { plan: OfferPlan; className?: string }) {
  return plan.sale?.ends_at ? <p className={cn('text-sm text-muted', className)}>Sale ends {formatDateTime(plan.sale.ends_at)}</p> : null;
}

function PlanCard({ plan, best, savings, savingsRow, wide, renew, signedIn, checkout }: {
  plan: OfferPlan; best: boolean; savings: Savings | null; savingsRow: boolean; wide: boolean; renew: boolean; signedIn: boolean; checkout: ReturnType<typeof useCheckout>;
}) {
  const [promo, setPromo] = useState('');
  return (
    <li className={cn('plan-card min-w-0 rounded-2xl border bg-surface p-5 sm:p-7', best ? 'border-ink/40' : 'border-line',
      wide ? 'grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]' : 'flex flex-col')}>
      <div className="flex flex-col">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="font-display min-w-0 text-2xl font-semibold break-words">{plan.name}</h3>
          {/* A fact, not a sales label: the lowest price per day among the plans shown. */}
          {best && <p className="text-[13px] font-medium text-accent-text">Best value</p>}
        </div>
        <p className="mt-2 text-sm text-muted break-words">{plan.description || 'Recorded video tutorials and the chart library.'}</p>
        {/* Every card keeps this row when one card has savings, so the prices line up. */}
        {savingsRow && (
          <p className="mt-6 flex h-6 items-center gap-2 text-sm">
            {plan.sale ? (
              <>
                <s className="text-muted tabular"><span className="sr-only">Normal price </span>{formatPrice(plan.price_minor)}</s>
                <span className="font-medium text-long">Save {formatPrice(plan.price_minor - plan.sale.total_minor)}</span>
              </>
            ) : savings && (
              <>
                <s className="text-muted tabular"><span className="sr-only">{savings.periods} payments of {savings.than} would cost </span>{formatPrice(savings.total)}</s>
                <span className="font-medium text-long">Save {formatPrice(savings.amount)}</span>
              </>
            )}
          </p>
        )}
        <p className={cn('flex flex-wrap items-baseline gap-x-2', savingsRow ? 'mt-1' : 'mt-6')}>
          <span className="font-display text-5xl font-semibold tabular">{formatPrice(planPrice(plan))}</span>
          <span className="text-sm text-muted">/ {plan.duration_days} days</span>
        </p>
        <SaleEnds plan={plan} className="mt-2" />
        <form className="mt-6 space-y-2" onSubmit={(e) => { e.preventDefault(); checkout.mutate({ kind: 'plan', productId: plan.id, promoCode: promo || undefined }); }}>
          <Button type="submit" size="lg" className="w-full" loading={checkout.isPending && checkout.variables?.productId === plan.id} disabled={checkout.isPending}>
            {!signedIn ? 'Sign in to join' : `${renew ? 'Renew' : 'Join'} for ${formatPrice(planPrice(plan))}`}
          </Button>
          {signedIn && <div className="text-center"><PromoField value={promo} onChange={setPromo} /></div>}
        </form>
        {signedIn
          ? <p className="mt-1 text-center text-[13px] text-muted">Your days start when we verify your transfer.</p>
          : <p className="mt-3 text-center text-[13px] text-muted">New here? Your account is created when you sign in with Google.</p>}
      </div>
      <div className={cn(wide ? 'md:border-l md:border-line md:pl-8' : 'mt-6 border-t border-line pt-6')}>
        <h4 className="text-sm font-semibold">What you get</h4>
        <ul className="mt-4 space-y-4">
          {planFeatures(plan).map(({ title, detail, included }) => (
            <li key={title} className={cn('flex gap-3', !included && 'opacity-60')}>
              {included ? <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ink" /> : <Minus aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />}
              <span className="min-w-0 text-sm">
                <span className="block font-medium break-words">{title}{!included && <span className="sr-only"> (not included)</span>}</span>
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
export function PricingCards({ plans, renew = false, checkout, methods, title, backdrop }: {
  plans: OfferPlan[];
  renew?: boolean;
  checkout: ReturnType<typeof useCheckout>;
  methods?: { id: string; label: string; kind: 'bank' | 'ewallet' }[];
  /** Shown as the panel heading; without it the heading is for screen readers only (the page has its own). */
  title?: string;
  /** Decoration drawn behind the cards only, so it never runs under text that has no card. */
  backdrop?: ReactNode;
}) {
  const { userId } = useAuth();
  // "Best value" is a fact, not a sales label: the lowest price per day, shown only when plans differ.
  const rates = plans.map((p) => planPrice(p) / p.duration_days);
  const lowest = Math.min(...rates);
  const bestId = plans.length > 1 && rates.filter((r) => r === lowest).length === 1 ? plans[rates.indexOf(lowest)]!.id : null;
  const wide = plans.length === 1;
  const best = plans.find((p) => p.id === bestId);
  const paid = plans.map((p) => ({ ...p, price_minor: planPrice(p) }));
  const savings = best ? planSavings({ ...best, price_minor: planPrice(best) }, paid) : null;
  return (
    <section aria-labelledby="offer" className="mb-8">
      {title ? (
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <h2 id="offer" className="font-display text-2xl font-semibold sm:text-3xl">{title}</h2>
          <p className="mt-2 text-sm text-muted">Pay once for each period by bank transfer or e-wallet. Nothing renews automatically, and nothing is charged to a card.</p>
        </div>
      ) : <h2 id="offer" className="sr-only">Membership plans</h2>}
      <div className="relative isolate">
      {backdrop}
      <ul className={cn( wide ? 'mx-auto max-w-4xl' : plans.length === 2 ? 'mx-auto grid max-w-4xl gap-5 md:grid-cols-2' : 'grid gap-5 md:grid-cols-2 xl:grid-cols-3')}>
        {plans.map((p) => <PlanCard key={p.id} plan={p} best={p.id === bestId} savings={p.id === bestId ? savings : null} savingsRow={Boolean(savings) || plans.some((x) => x.sale)} wide={wide} renew={renew} signedIn={Boolean(userId)} checkout={checkout} />)}
      </ul>
      </div>
      {checkout.isError && <div className="mx-auto mt-4 max-w-4xl"><Notice kind="error">{(checkout.error as Error).message}</Notice></div>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px]">
        <span className="text-muted">{methods?.length ? 'Pay into' : 'Pay by bank transfer or e-wallet QR. Every payment is checked by hand.'}</span>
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
    <section aria-labelledby="pricing-faq" className="mt-16 grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      <div>
        <h2 id="pricing-faq" className="font-display text-2xl font-semibold sm:text-3xl">Questions before you pay</h2>
        <p className="mt-3 text-sm text-muted">More answers in the <Link to="/faq" className="font-medium text-accent-text hover:underline">FAQ</Link>.</p>
      </div>
      <FaqList items={FAQS.filter((f) => f.pricing)} />
    </section>
  );
}
