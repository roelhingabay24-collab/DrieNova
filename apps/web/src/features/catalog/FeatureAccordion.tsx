import { Pause, Play } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface Feature { id: string; title: string; body: ReactNode; preview: ReactNode }

/**
 * Accordion with a synchronized preview (one item open; its preview crossfades in). While it is on screen
 * it moves to the next item when the open item's line fills. Hover, keyboard focus or the pause button
 * stop it; with reduced motion it never advances on its own. On touch screens the preview can be swiped.
 */
export function FeatureAccordion({ items, label, ms = 7000 }: { items: Feature[]; label: string; ms?: number }) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [inView, setInView] = useState(false);
  const [reduce] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const swipe = useRef<number | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(Boolean(e?.isIntersecting)), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const go = (i: number) => setActive((i + items.length) % items.length);
  const running = !reduce && !paused && !holding && inView;

  const onDown = (e: PointerEvent) => { if (e.pointerType !== 'mouse') swipe.current = e.clientX; };
  const onUp = (e: PointerEvent) => {
    if (swipe.current === null) return;
    const dx = e.clientX - swipe.current;
    swipe.current = null;
    if (Math.abs(dx) > 48) go(active + (dx < 0 ? 1 : -1));
  };

  return (
    <div ref={root} className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-14"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHolding(true)} onPointerLeave={() => setHolding(false)}
      onFocus={() => setHolding(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHolding(false); }}>
      <div className="order-2 lg:order-1" role="group" aria-label={label}>
        <div className="border-t border-line">
          {items.map((item, i) => {
            const open = i === active;
            return (
              <div key={item.id} className="relative border-b border-line">
                <h3>
                  <button type="button" id={`${uid}-${item.id}-tab`} aria-expanded={open} aria-controls={`${uid}-${item.id}-panel`} onClick={() => go(i)}
                    className={cn('flex w-full cursor-pointer items-baseline justify-between gap-4 py-5 text-left font-display text-xl font-semibold transition-colors sm:text-2xl',
                      open ? 'text-ink' : 'text-muted hover:text-ink')}>
                    {item.title}
                    <span aria-hidden className="font-mono text-xs font-normal text-muted tabular">{String(i + 1).padStart(2, '0')}</span>
                  </button>
                </h3>
                <div id={`${uid}-${item.id}-panel`} role="region" aria-labelledby={`${uid}-${item.id}-tab`}
                  className={cn('grid transition-[grid-template-rows] duration-500 ease-(--ease-out)', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                  <div className="overflow-hidden" inert={!open}>
                    <div className="pb-6 text-[15px] leading-relaxed text-muted">{item.body}</div>
                  </div>
                </div>
                {open && !reduce && (
                  <span aria-hidden key={`${item.id}-${active}`} onAnimationEnd={() => go(active + 1)}
                    style={{ ['--feature-ms' as string]: `${ms}ms`, animationPlayState: running ? 'running' : 'paused' } as CSSProperties}
                    className="feature-progress absolute inset-x-0 -bottom-px h-px bg-ink" />
                )}
              </div>
            );
          })}
        </div>
        {!reduce && (
          <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Play the tour' : 'Pause the tour'}
            className="mt-5 inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:min-h-11">
            <span key={paused ? 'play' : 'pause'} className="motion-pop inline-flex">{paused ? <Play aria-hidden className="size-3.5" /> : <Pause aria-hidden className="size-3.5" />}</span>
            {paused ? 'Play tour' : 'Pause tour'}
          </button>
        )}
      </div>

      {/* Previews share one grid cell, so the box keeps the tallest one's height and nothing jumps. */}
      <div className="order-1 grid touch-pan-y select-none lg:order-2" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { swipe.current = null; }}>
        {items.map((item, i) => (
          <div key={item.id} aria-hidden={i !== active} inert={i !== active}
            className={cn('[grid-area:1/1] transition-[opacity,scale] duration-700 ease-(--ease-out)', i === active ? 'opacity-100' : 'pointer-events-none scale-[0.985] opacity-0')}>
            {item.preview}
          </div>
        ))}
        <p className="mt-3 flex justify-center gap-1.5 [grid-area:2/1] lg:hidden" aria-hidden>
          {items.map((item, i) => <span key={item.id} className={cn('h-1 rounded-full transition-all duration-300', i === active ? 'w-5 bg-ink' : 'w-1.5 bg-line')} />)}
        </p>
      </div>
    </div>
  );
}
