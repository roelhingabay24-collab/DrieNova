import type { TradeOutcome } from '@drienova/shared';

export type JournalStatusFilter = '' | 'open' | 'closed';

export interface JournalFilterState {
  instrument: string;
  outcome: TradeOutcome | '';
  since: string;
  status: JournalStatusFilter;
}

export interface JournalFilterPreset {
  id: string;
  name: string;
  filters: JournalFilterState;
  createdAt: string;
}

export const MAX_JOURNAL_PRESETS = 8;
export const MAX_PRESET_NAME = 32;

const VALID_OUTCOMES: ReadonlySet<string> = new Set<TradeOutcome>([
  'target_hit',
  'stopped_out',
  'breakeven',
  'closed_manually',
  'invalidated',
]);

const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function storageKey(userId: string | null) {
  return `drienova-journal-presets:${userId || 'anon'}`;
}

export function normalizeFilters(raw: Partial<JournalFilterState> | null | undefined): JournalFilterState {
  const instrument = typeof raw?.instrument === 'string' ? raw.instrument.trim().slice(0, 30) : '';
  const outcome = typeof raw?.outcome === 'string' && VALID_OUTCOMES.has(raw.outcome)
    ? (raw.outcome as TradeOutcome)
    : '';
  const rawSince = typeof raw?.since === 'string' ? raw.since.trim() : '';
  const since = /^\d{4}-\d{2}-\d{2}$/.test(rawSince) && Number.isFinite(Date.parse(rawSince)) ? rawSince : '';
  const status: JournalStatusFilter = raw?.status === 'open' || raw?.status === 'closed' ? raw.status : '';
  return { instrument, outcome, since, status };
}

export function hasActiveFilters(f: JournalFilterState) {
  return Boolean(f.instrument || f.outcome || f.since || f.status);
}

export function filtersMatch(a: JournalFilterState, b: JournalFilterState) {
  return (
    a.instrument.trim().toUpperCase() === b.instrument.trim().toUpperCase()
    && a.outcome === b.outcome
    && a.since === b.since
    && a.status === b.status
  );
}

/** Returns YYYY-MM-DD for N days ago in Asia/Manila (PHT, UTC+8), independent of browser timezone. */
export function phtDaysAgoIso(days: number, now = new Date()) {
  return new Date(now.getTime() + PHT_OFFSET_MS - days * DAY_MS).toISOString().slice(0, 10);
}

export function defaultPresetName(
  f: JournalFilterState,
  outcomeLabels: Record<TradeOutcome, string>,
  sevenDaysAgoIso?: string,
) {
  const parts: string[] = [];
  if (f.instrument) parts.push(f.instrument.toUpperCase());
  if (f.status === 'open') parts.push('Open');
  if (f.status === 'closed') parts.push('Closed');
  if (f.outcome) parts.push(outcomeLabels[f.outcome]);
  if (f.since) parts.push(sevenDaysAgoIso && f.since === sevenDaysAgoIso ? 'Last 7d' : `Since ${f.since}`);
  return (parts.join(' · ') || 'Custom view').slice(0, MAX_PRESET_NAME);
}

export function loadJournalPresets(userId: string | null): JournalFilterPreset[] {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: JournalFilterPreset[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : null;
      const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, MAX_PRESET_NAME) : '';
      const filters = normalizeFilters(rec.filters as Partial<JournalFilterState>);
      if (!id || !name || !hasActiveFilters(filters)) continue;
      valid.push({
        id,
        name,
        filters,
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      });
      if (valid.length >= MAX_JOURNAL_PRESETS) break;
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveJournalPresets(userId: string | null, presets: JournalFilterPreset[]) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(presets.slice(0, MAX_JOURNAL_PRESETS)));
    return true;
  } catch {
    return false;
  }
}

export function filtersToSearchParams(f: JournalFilterState) {
  const next = new URLSearchParams();
  if (f.instrument) next.set('instrument', f.instrument);
  if (f.outcome) next.set('outcome', f.outcome);
  if (f.since) next.set('since', f.since);
  if (f.status) next.set('status', f.status);
  return next;
}
