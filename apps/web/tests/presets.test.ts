import { afterEach, describe, expect, it } from 'vitest';
import {
  defaultPresetName,
  filtersMatch,
  loadJournalPresets,
  MAX_JOURNAL_PRESETS,
  phtDaysAgoIso,
  saveJournalPresets,
  storageKey,
  type JournalFilterPreset,
} from '@/features/trades/presets';

afterEach(() => {
  window.localStorage.clear();
});

const outcomeLabels = {
  target_hit: 'Target hit',
  stopped_out: 'Stopped out',
  breakeven: 'Breakeven',
  closed_manually: 'Closed manually',
  invalidated: 'Invalidated',
} as const;

describe('journal filter presets', () => {
  it('computes PHT (UTC+8) dates accurately across day boundaries', () => {
    // 2026-12-08 17:00 UTC is 2026-12-09 01:00 PHT; 7 days prior is 2026-12-02.
    expect(phtDaysAgoIso(7, new Date('2026-12-08T17:00:00Z'))).toBe('2026-12-02');
    expect(phtDaysAgoIso(7, new Date('2026-12-08T04:00:00Z'))).toBe('2026-12-01');
  });

  it('builds readable default names including Last 7d shorthand', () => {
    expect(defaultPresetName(
      { instrument: 'btcusdt', outcome: '', since: '2026-12-01', status: 'open' },
      outcomeLabels,
      '2026-12-01',
    )).toBe('BTCUSDT · Open · Last 7d');
    expect(defaultPresetName(
      { instrument: '', outcome: 'target_hit', since: '', status: '' },
      outcomeLabels,
    )).toBe('Target hit');
  });

  it('matches filters case-insensitively on instrument', () => {
    expect(filtersMatch(
      { instrument: 'btcusdt ', outcome: '', since: '', status: 'open' },
      { instrument: 'BTCUSDT', outcome: '', since: '', status: 'open' },
    )).toBe(true);
    expect(filtersMatch(
      { instrument: 'BTCUSDT', outcome: '', since: '', status: 'open' },
      { instrument: 'BTCUSDT', outcome: '', since: '', status: 'closed' },
    )).toBe(false);
  });

  it('persists per-user presets, caps at MAX_JOURNAL_PRESETS, and ignores corrupted storage', () => {
    const sample = (i: number): JournalFilterPreset => ({
      id: `p-${i}`,
      name: `Preset ${i}`,
      filters: { instrument: `PAIR${i}`, outcome: '', since: '', status: 'open' },
      createdAt: '2026-12-08T00:00:00Z',
    });
    const many = Array.from({ length: MAX_JOURNAL_PRESETS + 3 }, (_, i) => sample(i));
    expect(saveJournalPresets('user-a', many)).toBe(true);
    expect(loadJournalPresets('user-a')).toHaveLength(MAX_JOURNAL_PRESETS);
    expect(loadJournalPresets('user-b')).toHaveLength(0);

    window.localStorage.setItem(storageKey('user-broken'), '{not-valid-json');
    expect(loadJournalPresets('user-broken')).toEqual([]);

    window.localStorage.setItem(
      storageKey('user-dirty'),
      JSON.stringify([
        { id: 'empty', name: 'No filters', filters: { instrument: '', outcome: '', since: '', status: '' } },
        { id: 'ok', name: 'Valid', filters: { instrument: 'ETH', outcome: 'bad_value', since: 'not-a-date', status: 'closed' } },
      ]),
    );
    expect(loadJournalPresets('user-dirty')).toEqual([
      expect.objectContaining({
        id: 'ok',
        name: 'Valid',
        filters: { instrument: 'ETH', outcome: '', since: '', status: 'closed' },
      }),
    ]);
  });
});
