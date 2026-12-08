import type { TradeOutcome } from '@drienova/shared';
import type { TradeWithUpdates } from './queries';

export interface JournalSummary {
  total: number;
  open: number;
  closed: number;
  outcomeTotal: number;
  outcomes: Record<TradeOutcome, number>;
  avgPlannedRR: number | null;
  topInstruments: { instrument: string; count: number }[];
}

function plannedRewardRisk(trade: TradeWithUpdates): number | null {
  const entry = trade.entry_price ? Number(trade.entry_price) : NaN;
  const target = trade.target_prices[0] ? Number(trade.target_prices[0]) : NaN;
  const stop = trade.stop_price ? Number(trade.stop_price) : NaN;
  if (!Number.isFinite(entry) || !Number.isFinite(target) || !Number.isFinite(stop)) return null;
  const risk = trade.direction === 'long' ? entry - stop : stop - entry;
  const reward = trade.direction === 'long' ? target - entry : entry - target;
  if (risk <= 0 || reward <= 0) return null;
  return reward / risk;
}

/** Summarizes loaded journal entries for historical educational review (no predictions or promises). */
export function summarizeJournal(trades: TradeWithUpdates[]): JournalSummary {
  const outcomes: Record<TradeOutcome, number> = {
    target_hit: 0,
    stopped_out: 0,
    breakeven: 0,
    closed_manually: 0,
    invalidated: 0,
  };
  let open = 0;
  let closed = 0;
  let outcomeTotal = 0;
  let rrSum = 0;
  let rrCount = 0;
  const instruments = new Map<string, number>();

  for (const t of trades) {
    if (t.status === 'open') open++;
    if (t.status === 'closed') closed++;
    instruments.set(t.instrument, (instruments.get(t.instrument) ?? 0) + 1);

    const rr = plannedRewardRisk(t);
    if (rr !== null) {
      rrSum += rr;
      rrCount++;
    }

    const latestOutcome = [...t.trade_updates].reverse().find((u) => u.kind === 'outcome' && u.outcome);
    if (latestOutcome?.outcome) {
      outcomes[latestOutcome.outcome]++;
      outcomeTotal++;
    }
  }

  const topInstruments = [...instruments.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([instrument, count]) => ({ instrument, count }));

  return {
    total: trades.length,
    open,
    closed,
    outcomeTotal,
    outcomes,
    avgPlannedRR: rrCount > 0 ? rrSum / rrCount : null,
    topInstruments,
  };
}
