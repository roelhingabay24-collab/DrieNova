import { Pause, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';

/*
  ILLUSTRATION ONLY. A hand-built EUR/USD-style sequence that walks through one ICT-style long setup:
  liquidity -> sweep -> displacement -> market structure shift -> fair value gap -> entry -> target.
  Not market data, not a recommendation. Labelled as such on the page.
*/
type Ohlc = readonly [o: number, h: number, l: number, c: number];
const CANDLES: Ohlc[] = [
  [1.0890, 1.0904, 1.0884, 1.0898], [1.0898, 1.0905, 1.0889, 1.0893], [1.0893, 1.0897, 1.0876, 1.0880], [1.0880, 1.0904, 1.0877, 1.0899],
  [1.0899, 1.0901, 1.0866, 1.0870], [1.0870, 1.0874, 1.0852, 1.0856], [1.0856, 1.0862, 1.0840, 1.0845], [1.0845, 1.0851, 1.0829, 1.0833],
  [1.0833, 1.0840, 1.0816, 1.0822], [1.0822, 1.0836, 1.0819, 1.0831], [1.0831, 1.0839, 1.0825, 1.0828], [1.0828, 1.0832, 1.0818, 1.0821],
  [1.0821, 1.0827, 1.0815, 1.0819], [1.0819, 1.0830, 1.0817, 1.0826], [1.0826, 1.0831, 1.0818, 1.0822], [1.0822, 1.0824, 1.0809, 1.0812],
  [1.0812, 1.0821, 1.0801, 1.0819], [1.0819, 1.0827, 1.0815, 1.0824], [1.0824, 1.0829, 1.0819, 1.0827], [1.0827, 1.0830, 1.0821, 1.0825],
  [1.0825, 1.0866, 1.0824, 1.0861], [1.0861, 1.0872, 1.0842, 1.0868], [1.0868, 1.0876, 1.0860, 1.0864], [1.0864, 1.0871, 1.0853, 1.0856],
  [1.0856, 1.0860, 1.0845, 1.0848], [1.0848, 1.0852, 1.0835, 1.0840], [1.0840, 1.0851, 1.0836, 1.0849], [1.0849, 1.0862, 1.0846, 1.0859],
  [1.0859, 1.0868, 1.0854, 1.0865], [1.0865, 1.0879, 1.0861, 1.0876], [1.0876, 1.0881, 1.0866, 1.0870], [1.0870, 1.0886, 1.0868, 1.0883],
  [1.0883, 1.0891, 1.0877, 1.0880], [1.0880, 1.0895, 1.0878, 1.0892], [1.0892, 1.0897, 1.0884, 1.0887], [1.0887, 1.0901, 1.0885, 1.0898],
  [1.0898, 1.0911, 1.0894, 1.0907], [1.0907, 1.0913, 1.0899, 1.0903], [1.0903, 1.0908, 1.0896, 1.0900], [1.0900, 1.0906, 1.0893, 1.0897],
];

const LEVEL = { bsl: 1.0905, ssl: 1.0815, sweep: 1.0801, mss: 1.0839, fvgLow: 1.0830, fvgHigh: 1.0842, entry: 1.0840, stop: 1.0798, target: 1.0905 };
const IDX = { bslFrom: 1, sslFrom: 8, sweep: 16, mssFrom: 10, displacement: 20, fvgFrom: 19, entry: 25, taken: 36 };

/** Chapters, in the order the replay reaches them. `at` is how many candles are on the chart when it stops there. */
export const CHAPTERS = [
  { id: 'liquidity', at: 13, title: 'Liquidity', body: 'Equal lows hold sell-side liquidity: the stops of traders who bought too early. The equal highs above hold buy-side liquidity.' },
  { id: 'sweep', at: 17, title: 'Liquidity sweep', body: 'Price trades through the equal lows, takes those stops, and closes back inside the range. The long wick is the evidence.' },
  { id: 'displacement', at: 21, title: 'Displacement', body: 'One large candle moves away with intent. Its size and speed show who is in control now.' },
  { id: 'mss', at: 21, title: 'Market structure shift', body: 'The displacement closes above the last lower high at 1.0839. Structure has shifted from down to up.' },
  { id: 'fvg', at: 22, title: 'Fair value gap', body: 'The candles either side of the displacement leave a gap between 1.0830 and 1.0842. Price often returns to it.' },
  { id: 'entry', at: 26, title: 'Entry, stop and target', body: 'Entry on the return into the gap at 1.0840. The stop sits below the sweep at 1.0798, where the idea is wrong. The target is the buy-side liquidity at 1.0905.' },
  { id: 'target', at: 40, title: 'Target reached', body: 'Price takes the equal highs. Many ideas do not play out like this one; the stop is there for those.' },
] as const;

type Frame = { count: number; chapter: number; ms: number };
const START = 8;
const CANDLE_MS = 190;
const HOLD_MS = 1500;

function buildTimeline(): Frame[] {
  const frames: Frame[] = [];
  let chapter = -1;
  for (let count = START; count <= CANDLES.length; count++) {
    frames.push({ count, chapter, ms: CANDLE_MS });
    CHAPTERS.forEach((c, i) => {
      if (c.at === count) { chapter = i; frames.push({ count, chapter, ms: HOLD_MS }); }
    });
  }
  return frames;
}

// Geometry, in viewBox units. The SVG stretches to its box; HTML labels sit on top at the same percentages.
const W = 1000, H = 560, AXIS = 64, TOP = 28, BOTTOM = 24;
const LO = 1.0790, HI = 1.0922;
const step = (W - AXIS) / CANDLES.length;
const x = (i: number) => (i + 0.5) * step;
const y = (p: number) => TOP + ((HI - p) / (HI - LO)) * (H - TOP - BOTTOM);
const pct = (vx: number, vy: number): CSSProperties => ({ left: `${(vx / W) * 100}%`, top: `${(vy / H) * 100}%` });
const fmt = (p: number) => p.toFixed(4);

function Label({ at, children, tone = 'muted', place = 'above', align = 'center', on }: {
  at: CSSProperties; children: string; tone?: 'muted' | 'ink' | 'up' | 'down' | 'accent'; place?: 'above' | 'below' | 'middle';
  align?: 'center' | 'start' | 'end'; on: boolean;
}) {
  const color = { muted: 'text-chart-muted', ink: 'text-chart-ink', up: 'text-chart-up-text', down: 'text-chart-down-text', accent: 'text-chart-accent' }[tone];
  const tx = align === 'center' ? '-50%' : align === 'end' ? '-100%' : '0';
  const ty = place === 'above' ? 'calc(-100% - 6px)' : place === 'below' ? '6px' : '-50%';
  return (
    <span aria-hidden data-on={on} style={{ ...at, translate: `${tx} ${ty}` }}
      className={cn('replay-note pointer-events-none absolute whitespace-nowrap rounded-[3px] bg-chart-bg/85 px-1 font-mono text-[10px] leading-4 sm:text-[11px]', color)}>
      {children}
    </span>
  );
}

/**
 * Market replay: candles print one at a time and the walk-through stops at each concept. It plays once
 * when it scrolls into view, can be paused, restarted or jumped by chapter, and never loops. With
 * reduced motion it opens on the finished chart.
 */
export function MarketReplay() {
  const timeline = useMemo(buildTimeline, []);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [frame, setFrame] = useState(() => (reduce ? timeline.length - 1 : 0));
  const [playing, setPlaying] = useState(false);
  const started = useRef(reduce);
  const box = useRef<HTMLDivElement>(null);

  const { count, chapter } = timeline[frame]!;
  const done = frame === timeline.length - 1;

  useEffect(() => {
    if (!playing) return;
    if (done) { setPlaying(false); return; }
    const t = window.setTimeout(() => setFrame((f) => Math.min(f + 1, timeline.length - 1)), timeline[frame]!.ms);
    return () => window.clearTimeout(t);
  }, [playing, frame, done, timeline]);

  // Start once, the first time most of the chart is on screen.
  useEffect(() => {
    const el = box.current;
    if (!el || started.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !started.current) { started.current = true; setPlaying(true); io.disconnect(); }
    }, { threshold: 0.45 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const jump = useCallback((i: number) => {
    started.current = true;
    setPlaying(false);
    setFrame(timeline.findIndex((f) => f.chapter === i));
  }, [timeline]);

  const toggle = () => {
    started.current = true;
    if (done) { setFrame(0); setPlaying(true); return; }
    setPlaying((p) => !p);
  };
  const restart = () => { started.current = true; setFrame(0); setPlaying(true); };

  const seen = (id: (typeof CHAPTERS)[number]['id']) => chapter >= CHAPTERS.findIndex((c) => c.id === id);
  const last = CANDLES[count - 1]!;
  const active = chapter >= 0 ? CHAPTERS[chapter]! : null;
  const axis = [1.0800, 1.0820, 1.0840, 1.0860, 1.0880, 1.0900, 1.0920];

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-12">
      <ol aria-label="Replay chapters" className="order-2 border-t border-line lg:order-1">
        {CHAPTERS.map((c, i) => (
          <li key={c.id} className="border-b border-line">
            <button type="button" onClick={() => jump(i)} aria-current={i === chapter ? 'step' : undefined}
              className={cn('group flex w-full cursor-pointer gap-4 py-3 text-left transition-colors pointer-coarse:min-h-11',
                i === chapter ? 'text-ink' : i < chapter ? 'text-ink/80' : 'text-muted hover:text-ink')}>
              <span className={cn('mt-0.5 font-mono text-xs tabular', i === chapter ? 'text-accent-text' : 'text-muted')}>{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0">
                <span className="block text-[15px] font-medium">{c.title}</span>
                {i === chapter && <span className="replay-body mt-1 hidden text-sm leading-relaxed text-muted lg:block">{c.body}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <figure className="order-1 min-w-0 lg:order-2">
        <div ref={box} className="overflow-hidden rounded-lg border border-line bg-chart-bg text-chart-ink">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-3 py-2 font-mono text-[11px] text-chart-text sm:text-xs">
            <p className="flex min-w-0 items-center gap-3">
              <span className="font-sans font-semibold text-chart-ink">EUR/USD</span><span>1H</span>
              <span className="hidden tabular sm:inline">O <span className="text-chart-muted">{fmt(last[0])}</span> H <span className="text-chart-muted">{fmt(last[1])}</span> L <span className="text-chart-muted">{fmt(last[2])}</span> C <span className={last[3] >= last[0] ? 'text-chart-up-text' : 'text-chart-down-text'}>{fmt(last[3])}</span></span>
            </p>
            <span className="shrink-0">Replay · illustration</span>
          </div>

          <div className="relative aspect-[4/3] sm:aspect-[1000/560]">
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" className="absolute inset-0 size-full"
              aria-label={`Illustrative replay of a long setup. ${active ? `${active.title}: ${active.body}` : 'Price drifts lower into a range.'}`}>
              {axis.map((p) => <line key={p} x1={0} x2={W - AXIS} y1={y(p)} y2={y(p)} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}
              {[0, 8, 16, 24, 32].map((i) => <line key={i} x1={x(i) - step / 2} x2={x(i) - step / 2} y1={0} y2={H} stroke="var(--chart-grid)" vectorEffect="non-scaling-stroke" />)}

              {/* Liquidity pools */}
              <g className="replay-note" data-on={seen('liquidity')}>
                <line x1={x(IDX.bslFrom)} x2={W - AXIS} y1={y(LEVEL.bsl)} y2={y(LEVEL.bsl)} stroke="var(--chart-muted)" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
                <line x1={x(IDX.sslFrom)} x2={x(IDX.sweep + 2)} y1={y(LEVEL.ssl)} y2={y(LEVEL.ssl)} stroke="var(--chart-muted)" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
              </g>
              {/* Market structure shift: the lower high that the displacement closes through */}
              <line className="replay-note" data-on={seen('mss')} x1={x(IDX.mssFrom)} x2={x(IDX.displacement)} y1={y(LEVEL.mss)} y2={y(LEVEL.mss)} stroke="var(--chart-ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              {/* Fair value gap */}
              <rect className="replay-note" data-on={seen('fvg')} x={x(IDX.fvgFrom)} width={W - AXIS - x(IDX.fvgFrom)} y={y(LEVEL.fvgHigh)} height={y(LEVEL.fvgLow) - y(LEVEL.fvgHigh)}
                fill="color-mix(in oklab, var(--chart-accent) 16%, transparent)" stroke="color-mix(in oklab, var(--chart-accent) 55%, transparent)" vectorEffect="non-scaling-stroke" />
              {/* Position: reward and risk zones from the entry candle */}
              <g className="replay-note" data-on={seen('entry')}>
                <rect x={x(IDX.entry)} width={W - AXIS - x(IDX.entry)} y={y(LEVEL.target)} height={y(LEVEL.entry) - y(LEVEL.target)} fill="color-mix(in oklab, var(--chart-up) 13%, transparent)" />
                <rect x={x(IDX.entry)} width={W - AXIS - x(IDX.entry)} y={y(LEVEL.entry)} height={y(LEVEL.stop) - y(LEVEL.entry)} fill="color-mix(in oklab, var(--chart-down) 13%, transparent)" />
                <line x1={x(IDX.entry)} x2={W - AXIS} y1={y(LEVEL.entry)} y2={y(LEVEL.entry)} stroke="var(--chart-ink)" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
                <line x1={x(IDX.entry)} x2={W - AXIS} y1={y(LEVEL.stop)} y2={y(LEVEL.stop)} stroke="var(--chart-down)" vectorEffect="non-scaling-stroke" />
              </g>

              {CANDLES.slice(0, count).map(([o, h, l, c], i) => {
                const up = c >= o;
                const color = up ? 'var(--chart-up)' : 'var(--chart-down)';
                const focus = i === IDX.displacement && seen('displacement');
                return (
                  <g key={i} className="replay-candle">
                    <line x1={x(i)} x2={x(i)} y1={y(h)} y2={y(l)} stroke={color} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
                    <rect x={x(i) - step * 0.32} width={step * 0.64} y={y(Math.max(o, c))} height={Math.max(1.5, Math.abs(y(o) - y(c)))} fill={color} />
                    {focus && <rect x={x(i) - step * 0.6} width={step * 1.2} y={y(h) - 6} height={y(l) - y(h) + 12} fill="none" stroke="var(--chart-ink)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
                  </g>
                );
              })}
            </svg>

            {/* The sweep marker is HTML so it stays round when the chart stretches. */}
            <span aria-hidden data-on={seen('sweep')} style={{ ...pct(x(IDX.sweep), y(LEVEL.sweep + 0.0002)), translate: '-50% -50%' }}
              className="replay-note pointer-events-none absolute size-7 rounded-full border-2 border-warn sm:size-9" />

            <div className="pointer-events-none absolute inset-y-0 right-0 hidden sm:block" style={{ width: `${(AXIS / W) * 100}%` }}>
              {axis.map((p) => (
                <span key={p} className="absolute right-2 -translate-y-1/2 font-mono text-[11px] text-chart-text tabular" style={{ top: `${(y(p) / H) * 100}%` }}>{fmt(p)}</span>
              ))}
            </div>

            <Label on={seen('liquidity')} at={pct(x(IDX.bslFrom), y(LEVEL.bsl))} align="start">Buy-side liquidity</Label>
            <Label on={seen('liquidity')} at={pct(x(IDX.sslFrom), y(LEVEL.ssl))} align="start" place="below">Sell-side liquidity</Label>
            <Label on={seen('sweep')} at={pct(x(IDX.sweep + 1.1), y(LEVEL.sweep + 0.0002))} align="start" place="middle" tone="ink">Sweep</Label>
            <Label on={seen('displacement')} at={pct(x(IDX.displacement), y(1.0866))} tone="ink">Displacement</Label>
            <Label on={seen('mss')} at={pct(x(IDX.mssFrom), y(LEVEL.mss))} align="start" tone="ink">MSS 1.0839</Label>
            <Label on={seen('fvg')} at={pct(x(IDX.fvgFrom + 3.6), y((LEVEL.fvgLow + LEVEL.fvgHigh) / 2))} align="start" place="middle" tone="accent">FVG</Label>
            <Label on={seen('entry')} at={pct(W - AXIS - 6, y(LEVEL.entry))} align="end" place="below" tone="ink">Entry 1.0840</Label>
            <Label on={seen('entry')} at={pct(W - AXIS - 6, y(LEVEL.stop))} align="end" place="above" tone="down">Stop 1.0798</Label>
            <Label on={seen('entry')} at={pct(x(IDX.entry) + 4, y(LEVEL.target))} align="start" place="above" tone="up">Target 1.0905</Label>
            <Label on={seen('target')} at={pct(x(IDX.taken), y(1.0913))} tone="up">Liquidity taken</Label>
          </div>

          <div className="flex items-center gap-2 border-t border-white/[0.06] px-2 py-1.5">
            <button type="button" onClick={toggle} aria-label={playing ? 'Pause replay' : done ? 'Play replay again' : 'Play replay'}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-chart-muted transition-colors hover:bg-white/[0.06] hover:text-chart-ink pointer-coarse:size-11">
              {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
            </button>
            <button type="button" onClick={restart} aria-label="Restart replay"
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-chart-muted transition-colors hover:bg-white/[0.06] hover:text-chart-ink pointer-coarse:size-11">
              <RotateCcw aria-hidden className="size-4" />
            </button>
            <div aria-hidden className="mx-2 h-0.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div className="h-full origin-left bg-chart-accent transition-[scale] duration-200" style={{ scale: `${frame / (timeline.length - 1)} 1` }} />
            </div>
            <span className="font-mono text-[11px] text-chart-text tabular">{count}/{CANDLES.length}</span>
          </div>
        </div>
        {/* Small screens: the step being shown, right under the chart (the full list follows below). */}
        <p className="mt-4 min-h-[4.5rem] text-sm leading-relaxed text-muted lg:hidden">
          {active ? <><span className="font-medium text-ink">{active.title}.</span> {active.body}</> : 'Price drifts lower into a range.'}
        </p>
        <figcaption className="mt-3 text-xs text-muted">Illustrative replay built for teaching. Not market data and not a recommendation.</figcaption>
      </figure>
    </div>
  );
}
