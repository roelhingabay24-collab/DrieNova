import { DAY_MS, daysUntil } from './time';

/**
 * UI mirror of the database visibility rule for trade posts. The database (RLS) is authoritative;
 * this only drives display (the window bar and labels). Never use it to decide access.
 */
export interface TradeWindow {
  state: 'draft' | 'scheduled' | 'visible' | 'expired';
  /** 1 at publication, 0 at expiry. */
  remaining: number;
  daysLeft: number;
}

export function tradeWindow(publishedAt: string | null, expiresAt: string | null, now: Date = new Date()): TradeWindow {
  if (!publishedAt || !expiresAt) return { state: 'draft', remaining: 0, daysLeft: 0 };
  const start = new Date(publishedAt).getTime();
  const end = new Date(expiresAt).getTime();
  const t = now.getTime();
  if (t < start) return { state: 'scheduled', remaining: 1, daysLeft: daysUntil(expiresAt, now) };
  if (t >= end) return { state: 'expired', remaining: 0, daysLeft: 0 };
  return { state: 'visible', remaining: (end - t) / (end - start), daysLeft: daysUntil(expiresAt, now) };
}

export interface MembershipPeriod {
  starts_at: string;
  ends_at: string;
  revoked_at: string | null;
}

export interface MembershipSummary {
  state: 'none' | 'active' | 'ending_soon' | 'expired';
  /** End of the continuous paid run that contains now (renewals stack end-to-start). */
  activeUntil: string | null;
  lastEndedAt: string | null;
}

export function summarizeMembership(periods: MembershipPeriod[], now: Date = new Date(), soonDays = 5): MembershipSummary {
  const live = periods
    .filter((p) => !p.revoked_at)
    .map((p) => ({ start: new Date(p.starts_at).getTime(), end: new Date(p.ends_at).getTime() }))
    .sort((a, b) => a.start - b.start);
  if (live.length === 0) return { state: 'none', activeUntil: null, lastEndedAt: null };

  const t = now.getTime();
  let until: number | null = null;
  for (const p of live) {
    if (until === null && p.start <= t && p.end > t) until = p.end;
    else if (until !== null && p.start <= until && p.end > until) until = p.end; // contiguous renewal
  }
  if (until === null) {
    const ended = live.filter((p) => p.end <= t).map((p) => p.end);
    return { state: 'expired', activeUntil: null, lastEndedAt: ended.length ? new Date(Math.max(...ended)).toISOString() : null };
  }
  return {
    state: until - t <= soonDays * DAY_MS ? 'ending_soon' : 'active',
    activeUntil: new Date(until).toISOString(),
    lastEndedAt: null,
  };
}
