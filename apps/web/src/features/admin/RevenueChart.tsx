import { DAY_MS, DISPLAY_TIME_ZONE, formatDate, formatMinor } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { useState, type PointerEvent } from 'react';
import { cn } from '@/lib/cn';
import { db } from '@/lib/supabase';

export interface RevenueDay { day: string; paid_orders: number; gross_minor: number; discount_minor: number }

export function useRevenue(days: number) {
  return useQuery({
    queryKey: ['admin-revenue', days],
    queryFn: async () => {
      const to = new Date();
      const { data, error } = await db().rpc('admin_revenue_summary', { p_from: new Date(to.getTime() - days * DAY_MS).toISOString(), p_to: to.toISOString() });
      if (error) throw error;
      return (data as RevenueDay[]).map((r) => ({ ...r, gross_minor: Number(r.gross_minor), discount_minor: Number(r.discount_minor), paid_orders: Number(r.paid_orders) }));
    },
  });
}

export const dayLabel = (day: string) => formatDate(`${day}T00:00:00+08:00`);
const manilaDay = new Intl.DateTimeFormat('en-CA', { timeZone: DISPLAY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const plural = (n: number) => `${n} paid ${n === 1 ? 'order' : 'orders'}`;

/** Every calendar day in the period, so days without a sale show as gaps instead of disappearing. */
export function fillDays(rows: RevenueDay[], days: number, now = Date.now()): RevenueDay[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return Array.from({ length: days + 1 }, (_, i) => {
    const day = manilaDay.format(now - (days - i) * DAY_MS);
    return byDay.get(day) ?? { day, paid_orders: 0, gross_minor: 0, discount_minor: 0 };
  });
}

/** The next round peso amount (1, 2 or 5 times a power of ten) at or above the largest day. */
export function axisTop(minor: number) {
  const pesos = Math.max(1, minor / 100);
  const power = 10 ** Math.floor(Math.log10(pesos));
  return ([1, 2, 5, 10].find((step) => step * power >= pesos) ?? 10) * power * 100;
}
const axisLabel = (minor: number) => `₱${(minor / 100).toLocaleString('en-PH')}`;

export function RevenueChart({ rows, days, className }: { rows: RevenueDay[]; days: number; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const series = fillDays(rows, days);
  const best = series.reduce((top, row) => (row.gross_minor > top.gross_minor ? row : top), series[0]!);
  const top = axisTop(best.gross_minor);
  const shown = active === null ? best : series[active]!;
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.min(series.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * series.length))));
  };
  return (
    <figure className={cn('m-0', className)}>
      <figcaption className="mb-3 text-sm text-muted">
        {active === null ? 'Best day: ' : ''}<span className="font-medium text-ink">{dayLabel(shown.day)}</span>
        <span className="tabular-nums"> · {formatMinor(shown.gross_minor)} · {plural(shown.paid_orders)}</span>
      </figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden className="flex h-40 flex-col justify-between text-right text-xs leading-none text-muted tabular-nums">
          <span>{axisLabel(top)}</span><span>{axisLabel(top / 2)}</span><span>₱0</span>
        </div>
        <div role="img" aria-label={`Paid revenue by day. Best day ${dayLabel(best.day)} with ${plural(best.paid_orders)}.`}
          onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setActive(null)}
          className="relative flex h-40 touch-pan-y items-end border-b border-line">
          <span aria-hidden className="absolute inset-x-0 top-0 border-t border-line/60" />
          <span aria-hidden className="absolute inset-x-0 top-1/2 border-t border-line/60" />
          {series.map((row, index) => (
            <span key={row.day} className={cn('relative flex h-full min-w-0 flex-1 items-end justify-center px-px', active === index && 'bg-surface-2')}>
              {row.gross_minor > 0 && <span className="w-full max-w-6 rounded-t bg-accent" style={{ height: `max(2px, ${(row.gross_minor / top) * 100}%)` }} />}
            </span>
          ))}
        </div>
        <div aria-hidden className="col-start-2 mt-2 flex justify-between text-xs text-muted">
          <span>{dayLabel(series[0]!.day)}</span><span>Today</span>
        </div>
      </div>
    </figure>
  );
}
