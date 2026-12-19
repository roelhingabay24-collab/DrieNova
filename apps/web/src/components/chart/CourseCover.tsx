import { hashSeed, pathCandles } from './CandleChart';

/**
 * Cover art for a course, drawn from its slug: a dark chart canvas with a price path, so every course
 * gets a distinct, on-subject cover without stock photos. Decorative; the course title is real text nearby.
 * When the course has an uploaded cover (`src`), that image is shown instead.
 */
export function CourseCover({ slug, src, className = '' }: { slug: string; src?: string | null; className?: string }) {
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" className={`block size-full object-cover ${className}`} />;
  const seed = hashSeed(slug);
  const shapes: [number, number][][] = [
    [[0, 50], [10, 42], [18, 58], [26, 46], [36, 70], [44, 64], [52, 82]], // breakout and retest
    [[0, 70], [12, 58], [20, 66], [30, 40], [38, 48], [52, 30]], // downtrend, lower highs
    [[0, 48], [14, 52], [22, 46], [30, 54], [40, 47], [52, 52]], // range
    [[0, 40], [8, 30], [16, 46], [26, 60], [34, 55], [44, 76], [52, 72]], // sweep then trend
  ];
  const way = shapes[seed % shapes.length]!;
  const candles = pathCandles(52, way, { seed, noise: 3.4 });
  const vals = candles.flatMap((k) => [k.h, k.l]);
  const lo = Math.min(...vals) - 4;
  const hi = Math.max(...vals) + 4;
  const W = 520;
  const H = 300;
  const y = (p: number) => 24 + ((hi - p) / (hi - lo)) * (H - 48);
  const step = W / candles.length;
  const level = candles[Math.floor(candles.length * 0.55)]!.c;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden preserveAspectRatio="xMidYMid slice" className={`block size-full ${className}`}>
      <rect width={W} height={H} fill="var(--chart-bg)" />
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--chart-grid)" />)}
      <line x1="0" x2={W} y1={y(level)} y2={y(level)} stroke="#5d6b82" strokeDasharray="5 4" />
      {candles.map((k, i) => {
        const up = k.c >= k.o;
        const cx = i * step + step / 2;
        const color = up ? 'var(--chart-up)' : 'var(--chart-down)';
        return (
          <g key={i} opacity={0.35 + (i / candles.length) * 0.65}>
            <line x1={cx} x2={cx} y1={y(k.h)} y2={y(k.l)} stroke={color} strokeWidth="1.2" />
            <rect x={cx - step * 0.31} y={y(Math.max(k.o, k.c))} width={step * 0.62} height={Math.max(1.5, Math.abs(y(k.o) - y(k.c)))} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}
