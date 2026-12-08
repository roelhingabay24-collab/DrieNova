import { formatDateTime, tradeWindow, type TradePost, type TradeUpdate } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight, ImageIcon, Maximize2, SplitSquareHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { openSignedMedia } from './queries';

const outcomeLabel: Record<string, string> = {
  target_hit: 'Target hit',
  stopped_out: 'Stopped out',
  breakeven: 'Closed at breakeven',
  closed_manually: 'Closed manually',
  invalidated: 'Invalidated before entry',
};

export const statusLabel: Record<TradePost['status'], string> = { draft: 'Draft', open: 'Open', closed: 'Closed', cancelled: 'Cancelled' };

function Level({ label, value, tone }: { label: string; value: string | null; tone?: 'long' | 'short' }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn('font-mono text-sm font-medium tabular', tone === 'long' && 'text-long', tone === 'short' && 'text-short')}>
        {value ?? '—'}
      </dd>
    </div>
  );
}

/** Direction always as arrow + word, colour only reinforces it. */
export function Direction({ direction, className }: { direction: TradePost['direction']; className?: string }) {
  const isLong = direction === 'long';
  const Icon = isLong ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn('inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-medium',
      isLong ? 'bg-long-soft text-long' : 'bg-short-soft text-short', className)}>
      <Icon aria-hidden className="size-3.5" />{isLong ? 'Long' : 'Short'}
    </span>
  );
}

function rewardRisk(trade: Pick<TradePost, 'direction' | 'entry_price' | 'target_prices' | 'stop_price'>) {
  const entry = trade.entry_price ? Number(trade.entry_price) : NaN;
  const target = trade.target_prices[0] ? Number(trade.target_prices[0]) : NaN;
  const stop = trade.stop_price ? Number(trade.stop_price) : NaN;
  if (!Number.isFinite(entry) || !Number.isFinite(target) || !Number.isFinite(stop)) return null;
  const risk = trade.direction === 'long' ? entry - stop : stop - entry;
  const reward = trade.direction === 'long' ? target - entry : entry - target;
  if (risk <= 0 || reward <= 0) return null;
  return `${(reward / risk).toFixed(1)} : 1`;
}

function TradeChartPreview({ tradeId, instrument, hasComparison, onViewChart }: { tradeId: string; instrument: string; hasComparison: boolean; onViewChart: () => void }) {
  const [broken, setBroken] = useState(false);
  const preview = useQuery({
    queryKey: ['trade-chart-preview', tradeId],
    queryFn: () => openSignedMedia('trade_chart', tradeId),
    staleTime: 4 * 60_000,
    retry: false,
  });

  if (preview.data?.url && !broken) {
    return (
      <button
        type="button"
        onClick={onViewChart}
        aria-label="View chart"
        className="group relative mt-3 block w-full cursor-pointer overflow-hidden rounded-lg border border-line bg-surface-2 text-left transition-colors hover:border-accent/60"
      >
        <img
          src={preview.data.url}
          alt={`Annotated chart for ${instrument}`}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="aspect-[16/10] w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02]"
        />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-md border border-line bg-surface/90 px-2.5 py-1 text-xs font-medium text-ink shadow-xs backdrop-blur-xs">
          {hasComparison ? <SplitSquareHorizontal aria-hidden className="size-3.5 text-accent-text" /> : <Maximize2 aria-hidden className="size-3.5 text-accent-text" />}
          {hasComparison ? 'Compare before / after' : 'Expand chart'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onViewChart}
      className="mt-3 inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-2/40 px-3 text-sm font-medium text-accent-text transition-colors hover:border-accent/50 hover:bg-accent-soft/40"
    >
      {hasComparison ? <SplitSquareHorizontal aria-hidden className="size-4" /> : <ImageIcon aria-hidden className="size-4" />}
      View chart{hasComparison ? ' (Before / After)' : ''}
    </button>
  );
}

/**
 * The trade ticket: DrieNova's signature element. A bordered panel with the call's levels in
 * monospace and a visibility bar that shows how much of the feed window is left.
 */
export function TradeTicket({
  trade, updates = [], example = false, onViewChart, previewChart = false, now, index = 0,
}: {
  trade: TradePost;
  updates?: TradeUpdate[];
  example?: boolean;
  onViewChart?: () => void;
  /** When true, lazily loads a clickable 16:10 signed thumbnail for the selected ticket. */
  previewChart?: boolean;
  now?: Date;
  /** Position in a list; staggers the print-in animation. */
  index?: number;
}) {
  const window = tradeWindow(trade.published_at, trade.expires_at, now);
  const rr = rewardRisk(trade);
  const titleId = `trade-${trade.id}`;
  const outcomeChart = [...updates].reverse().find((u) => Boolean(u.chart_path));
  const hasAnyChart = Boolean(trade.chart_path || outcomeChart);
  const hasComparison = Boolean(trade.chart_path && outcomeChart);

  return (
    <article aria-labelledby={titleId} style={{ ['--i' as string]: index }}
      className="motion-print relative overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div>
          <p className="text-xs text-muted">
            {example ? 'Example entry' : trade.published_at ? formatDateTime(trade.published_at) : 'Not published'}
          </p>
          <h3 id={titleId} className="mt-1 text-lg font-semibold tracking-[-0.01em]">
            {trade.instrument}
            {trade.timeframe && <span className="ml-2 text-sm font-normal text-muted">{trade.timeframe}</span>}
          </h3>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Direction direction={trade.direction} />
          <Badge tone={trade.status === 'open' ? 'accent' : 'neutral'}>{statusLabel[trade.status]}</Badge>
        </div>
      </div>

      <dl className="mx-5 mt-4 divide-y divide-dashed divide-line border-y border-dashed border-line">
        <Level label="Entry" value={trade.entry_price} />
        {trade.target_prices.length === 0 && <Level label="Target" value={null} />}
        {trade.target_prices.map((t, i) => (
          <Level key={i} label={trade.target_prices.length > 1 ? `Target ${i + 1}` : 'Target'} value={t} tone="long" />
        ))}
        <Level label="Stop" value={trade.stop_price} tone="short" />
        {rr && <Level label="Reward : risk" value={rr} />}
      </dl>

      <div className="px-5 py-4">
        <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{trade.rationale}</p>
        {hasAnyChart && onViewChart && (
          previewChart && trade.chart_path ? (
            <TradeChartPreview tradeId={trade.id} instrument={trade.instrument} hasComparison={hasComparison} onViewChart={onViewChart} />
          ) : (
            <button type="button" onClick={onViewChart}
              className="mt-3 inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium text-accent-text underline-offset-4 hover:underline">
              {hasComparison ? <SplitSquareHorizontal aria-hidden className="size-4" /> : <ImageIcon aria-hidden className="size-4" />}
              View chart{hasComparison ? ' (Before / After)' : ''}
            </button>
          )
        )}
        {updates.length > 0 && (
          <ol className="mt-4 space-y-2 border-l-2 border-line pl-4" aria-label="Updates">
            {updates.map((u) => (
              <li key={u.id} className="text-sm">
                <span className="text-xs font-medium text-muted">
                  {u.kind === 'outcome' && u.outcome ? outcomeLabel[u.outcome] : u.kind === 'correction' ? 'Correction' : 'Note'} · {formatDateTime(u.created_at)}
                </span>
                <p className="whitespace-pre-line">{u.notes}</p>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="border-t border-line px-5 pb-4 pt-3">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>In feed</span>
          <span className="tabular">
            {window.state === 'visible' ? `${window.daysLeft} day${window.daysLeft === 1 ? '' : 's'} left` :
             window.state === 'expired' ? 'Archived' : window.state === 'draft' ? 'Draft' : 'Scheduled'}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2" role="meter" aria-label="Time left in the member feed"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(window.remaining * 100)}>
          <div className="motion-fill h-full rounded-full bg-accent" style={{ width: `${Math.round(window.remaining * 100)}%`, ['--i' as string]: index }} />
        </div>
      </div>
    </article>
  );
}
