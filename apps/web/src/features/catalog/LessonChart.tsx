import { cn } from '@/lib/cn';

/*
  ILLUSTRATION ONLY. A hand-built EUR/USD-style sequence: a sweep of the lows, a shift in structure, then an entry with
  its stop. Not market data, not a recommendation. Labelled as such under the chart.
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

const LEVEL = { lows: 1.0815, sweep: 1.0804, shift: 1.0839, entry: 1.084, stop: 1.0798, target: 1.0905 };
const SWEEP = 16, SHIFT = 20, ENTRY = 25;

const W = 1312, H = 520, LO = 1.0788, HI = 1.0918;
const step = (W - 40) / CANDLES.length;
const x = (i: number) => 20 + (i + 0.5) * step;
const y = (p: number) => ((HI - p) / (HI - LO)) * H;
const from = x(ENTRY) - step / 2;

/** Words sit on the drawing in HTML, so they keep their size when it scales. */
function Label({ i, price, className, children }: { i: number; price: number; className: string; children: string }) {
  return (
    <span className={cn('absolute whitespace-nowrap text-[13px] font-semibold leading-tight sm:text-[15px]', className)}
      style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(price) / H) * 100}%` }}>{children}</span>
  );
}

/** One setup with three marks. Phones see the part where it happens. It draws itself once as it scrolls in. */
export function LessonChart({ className }: { className?: string }) {
  return (
    <figure className={className}>
      <div role="img" aria-label="Illustrative chart: price sweeps the lows, shifts structure upward, then returns to an entry with its stop below the sweep."
        className="lesson-chart relative flow-root overflow-hidden">
        <div aria-hidden className="relative float-right w-[163%] sm:float-none sm:w-full">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
            <rect x={from} y={y(LEVEL.target)} width={W - from} height={y(LEVEL.entry) - y(LEVEL.target)} className="fill-chart-up/12" />
            <rect x={from} y={y(LEVEL.entry)} width={W - from} height={y(LEVEL.stop) - y(LEVEL.entry)} className="fill-chart-down/14" />
            <g className="stroke-muted" strokeDasharray="4 5">
              <path d={`M${x(6)} ${y(LEVEL.lows)}H${x(SWEEP) + 30}`} />
              <path d={`M${x(9)} ${y(LEVEL.shift)}H${x(SHIFT)}`} />
            </g>
            <path d={`M${from} ${y(LEVEL.entry)}H${W}`} className="stroke-ink" strokeWidth={1.5} />
            {CANDLES.map(([o, h, l, c], i) => (
              <g key={i} className={c >= o ? 'fill-chart-up stroke-chart-up' : 'fill-chart-down stroke-chart-down'}>
                <path d={`M${x(i)} ${y(h)}V${y(l)}`} strokeWidth={1.5} />
                <rect x={x(i) - step / 3} y={y(Math.max(o, c))} width={(step * 2) / 3} height={Math.max(2, Math.abs(y(o) - y(c)))} stroke="none" />
              </g>
            ))}
            <circle cx={x(SWEEP)} cy={y(LEVEL.sweep)} r={17} fill="none" strokeWidth={2.5} className="stroke-warn" />
          </svg>
          <Label i={SWEEP} price={LEVEL.sweep} className="translate-x-3.5 -translate-y-1/2 text-warn sm:translate-x-6">Sweep</Label>
          <Label i={17} price={LEVEL.shift} className="-translate-y-[1.6em] text-ink">Shift</Label>
          <Label i={33} price={LEVEL.entry} className="translate-y-2 text-ink">Entry</Label>
          <Label i={33} price={LEVEL.stop} className="-translate-y-[1.6em] text-short">Stop</Label>
        </div>
      </div>
      <figcaption className="mt-4 text-[13px] text-muted">Illustration, not market data.</figcaption>
    </figure>
  );
}
