import { tradeWindow, type TradePost, type TradeUpdate } from '@drienova/shared';
import { useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';
import { Direction, statusLabel } from './TradeTicket';

export type TradeWithUpdates = TradePost & { trade_updates: TradeUpdate[] };

export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return '';
  const m = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** Subscribes to a media query; used to render one detail view instead of hiding a duplicate. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => { const mq = matchMedia(query); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); },
    () => matchMedia(query).matches,
    () => false,
  );
}

function windowLabel(t: TradePost) {
  const w = tradeWindow(t.published_at, t.expires_at);
  return w.state === 'visible' ? `${w.daysLeft}d left` : w.state === 'expired' ? 'Archived' : w.state === 'draft' ? 'Draft' : 'Scheduled';
}

/**
 * One trade call as a dense, scannable row: what (instrument, side, reasoning) on the first line,
 * levels and age on the second. Selection lives in the URL (?post=id) so it survives reloads and Back.
 */
export function TradeRow({ trade, to, selected = false, index = 0, compact = false }: {
  trade: TradeWithUpdates; to: string; selected?: boolean; index?: number;
  /** Inside a bordered panel: tighter side padding, and a normal navigation (not a replace). */
  compact?: boolean;
}) {
  const last = (trade.trade_updates ?? []).at(-1);
  return (
    <Link to={to} replace={!compact} aria-current={selected ? 'true' : undefined} style={{ ['--i' as string]: index }}
      className={cn('motion-rise group grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-l-2 px-4 py-3 transition-colors', !compact && 'sm:px-6',
        selected ? 'border-l-accent bg-surface-2' : 'border-l-transparent hover:bg-surface-2/50')}>
      <p className="min-w-0 truncate text-sm">
        <span className="font-medium text-ink">{trade.instrument}</span>
        {trade.timeframe && <span className="ml-1.5 text-muted">{trade.timeframe}</span>}
        <span className="ml-2 text-muted">{trade.rationale}</span>
      </p>
      <span className="text-right text-xs tabular text-muted">{windowLabel(trade)}</span>
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
        <Direction direction={trade.direction} />
        <span>{statusLabel[trade.status]}</span>
        <span className="hidden truncate font-mono tabular sm:inline">
          {trade.entry_price ?? '—'} → {trade.target_prices[0] ?? '—'} · stop {trade.stop_price ?? '—'}
        </span>
        {last && <span className="truncate">· {last.kind === 'outcome' ? 'Outcome posted' : last.kind === 'correction' ? 'Corrected' : 'Note added'}</span>}
      </div>
      <time dateTime={trade.published_at ?? undefined} className="text-right text-xs tabular text-muted">{ago(trade.published_at)}</time>
    </Link>
  );
}
