import { useId } from 'react';

export interface Candle { o: number; h: number; l: number; c: number }

export interface Position {
  side: 'long' | 'short';
  /** Candle index where the position opens; the risk/reward zones run from here to the right edge. */
  from: number;
  entry: number;
  target: number;
  stop: number;
}

export interface Note {
  /** Candle index and price the note points at. */
  at: number;
  price: number;
  text: string;
  /** Which side of the point the label sits on. */
  place?: 'above' | 'below';
}

/** Small seeded PRNG, so example charts look the same on every render and in every screenshot. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Builds example candles that pass through the given waypoints ([index, close]) with seeded noise.
 * `forceLow` / `forceHigh` pin a wick, e.g. the liquidity sweep in a setup. Illustration only.
 */
export function pathCandles(count: number, waypoints: [number, number][], opts: {
  seed: number; noise: number; forceLow?: [number, number]; forceHigh?: [number, number];
}): Candle[] {
  const rand = seeded(opts.seed);
  const pts = [...waypoints].sort((a, b) => a[0] - b[0]);
  const base = (i: number) => {
    const j = pts.findIndex((p) => p[0] >= i);
    if (j <= 0) return pts[j === 0 ? 0 : pts.length - 1]![1];
    const [x0, y0] = pts[j - 1]!;
    const [x1, y1] = pts[j]!;
    return y0 + ((y1 - y0) * (i - x0)) / (x1 - x0);
  };
  const out: Candle[] = [];
  let prev = base(0);
  for (let i = 0; i < count; i++) {
    const c = base(i) + (rand() - 0.5) * opts.noise * 2;
    const o = prev;
    let h = Math.max(o, c) + rand() * opts.noise * 0.9;
    let l = Math.min(o, c) - rand() * opts.noise * 0.9;
    if (opts.forceLow?.[0] === i) l = opts.forceLow[1];
    if (opts.forceHigh?.[0] === i) h = opts.forceHigh[1];
    out.push({ o, h, l, c });
    prev = c;
  }
  return out;
}

const W = 880;
const H = 400;
const AXIS = 76; // right price axis
const PAD_T = 18;
const PAD_B = 22;

/**
 * A candlestick chart drawn in SVG, TradingView-style: dark canvas, right price axis, and an optional
 * position tool (green reward zone, red risk zone, entry/target/stop tags). Static and keyboard-free;
 * the accessible description is the `label` prop, so screen readers get the setup in words.
 */
export function CandleChart({ candles, position, notes = [], digits = 4, label, animate = true, className = '' }: {
  candles: Candle[]; position?: Position; notes?: Note[]; digits?: number; label: string; animate?: boolean; className?: string;
}) {
  const clip = useId();
  const plotW = W - AXIS;
  const values = candles.flatMap((k) => [k.h, k.l]);
  if (position) values.push(position.target, position.stop, position.entry);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.08;
  const min = lo - pad;
  const max = hi + pad;
  const y = (p: number) => PAD_T + ((max - p) / (max - min)) * (H - PAD_T - PAD_B);
  const step = plotW / candles.length;
  const x = (i: number) => i * step + step / 2;
  const body = Math.max(2, step * 0.62);
  const fmt = (p: number) => p.toFixed(digits);

  const grid = Array.from({ length: 6 }, (_, i) => min + ((max - min) * (i + 0.5)) / 6);
  const last = candles.at(-1)!;
  const tags = position ? [
    { price: position.target, fill: 'var(--chart-up)', text: 'Target' },
    { price: position.entry, fill: '#5d6b82', text: 'Entry' },
    { price: position.stop, fill: 'var(--chart-down)', text: 'Stop' },
  ] : [];
  const tagYs = [y(last.c), ...tags.map((t) => y(t.price))];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className={`block h-auto w-full select-none ${className}`}
      style={{ fontFamily: 'var(--font-mono)' }}>
      <rect width={W} height={H} fill="var(--chart-bg)" />
      <defs><clipPath id={clip}><rect x="0" y="0" width={plotW} height={H} /></clipPath></defs>

      {grid.map((g) => {
        const gy = y(g);
        const overlapsTag = tagYs.some((ty) => Math.abs(ty - gy) < 17);
        return (
          <g key={g}>
            <line x1="0" x2={plotW} y1={gy} y2={gy} stroke="var(--chart-grid)" strokeWidth="1" />
            {!overlapsTag && <text x={plotW + 8} y={gy + 4} fontSize="11" fill="var(--chart-text)">{fmt(g)}</text>}
          </g>
        );
      })}
      {Array.from({ length: Math.floor(candles.length / 10) }, (_, i) => (i + 1) * 10).map((i) => (
        <line key={i} x1={x(i)} x2={x(i)} y1="0" y2={H} stroke="var(--chart-grid)" strokeWidth="1" />
      ))}
      <line x1={plotW} x2={plotW} y1="0" y2={H} stroke="var(--chart-grid)" />

      <g clipPath={`url(#${clip})`}>
        {position && (
          <g className={animate ? 'chart-zone' : undefined}>
            <rect x={x(position.from) - step / 2} width={plotW - x(position.from) + step / 2}
              y={Math.min(y(position.target), y(position.entry))} height={Math.abs(y(position.target) - y(position.entry))}
              fill="var(--chart-up)" fillOpacity="0.16" />
            <rect x={x(position.from) - step / 2} width={plotW - x(position.from) + step / 2}
              y={Math.min(y(position.stop), y(position.entry))} height={Math.abs(y(position.stop) - y(position.entry))}
              fill="var(--chart-down)" fillOpacity="0.16" />
            {tags.map((t) => (
              <line key={t.text} x1={x(position.from) - step / 2} x2={plotW} y1={y(t.price)} y2={y(t.price)}
                stroke={t.fill} strokeWidth="1.25" strokeDasharray={t.text === 'Entry' ? '0' : '5 4'} />
            ))}
          </g>
        )}

        {candles.map((k, i) => {
          const up = k.c >= k.o;
          const color = up ? 'var(--chart-up)' : 'var(--chart-down)';
          const top = y(Math.max(k.o, k.c));
          const h = Math.max(1.5, Math.abs(y(k.o) - y(k.c)));
          return (
            <g key={i} className={animate ? 'chart-candle' : undefined} style={animate ? { ['--i' as string]: i } : undefined}>
              <line x1={x(i)} x2={x(i)} y1={y(k.h)} y2={y(k.l)} stroke={color} strokeWidth="1.2" />
              <rect x={x(i) - body / 2} y={top} width={body} height={h} fill={color} rx="0.75" />
            </g>
          );
        })}

        {notes.map((n) => {
          const below = n.place === 'below';
          const ty = y(n.price) + (below ? 34 : -30);
          return (
            <g key={n.text} className={animate ? 'chart-zone' : undefined}>
              <line x1={x(n.at)} x2={x(n.at)} y1={y(n.price) + (below ? 6 : -6)} y2={ty + (below ? -12 : 6)} stroke="#c9d3e3" strokeWidth="1" />
              <circle cx={x(n.at)} cy={y(n.price)} r="3.5" fill="none" stroke="#c9d3e3" strokeWidth="1.25" />
              <text x={x(n.at) + 6} y={ty} fontSize="12" fill="#dfe6f1" style={{ fontFamily: 'var(--font-sans)' }}>{n.text}</text>
            </g>
          );
        })}
      </g>

      {/* Last price, then the position's tags on top, as on a trading terminal's price axis. */}
      <g>
        <rect x={plotW + 2} y={y(last.c) - 9} width={AXIS - 4} height="18" rx="2" fill={last.c >= last.o ? 'var(--chart-up)' : 'var(--chart-down)'} />
        <text x={plotW + 8} y={y(last.c) + 4} fontSize="11" fill="#fff" fontWeight="600">{fmt(last.c)}</text>
      </g>
      {tags.map((t) => (
        <g key={t.text}>
          <rect x={plotW + 2} y={y(t.price) - 9} width={AXIS - 4} height="18" rx="2" fill={t.fill} />
          <text x={plotW + 8} y={y(t.price) + 4} fontSize="11" fill="#fff" fontWeight="600">{fmt(t.price)}</text>
          <text x={plotW - 8} y={y(t.price) - 6} fontSize="11" fill={t.fill === '#5d6b82' ? '#c4cddb' : t.fill} textAnchor="end"
            style={{ fontFamily: 'var(--font-sans)' }} fontWeight="600">{t.text}</text>
        </g>
      ))}
    </svg>
  );
}
