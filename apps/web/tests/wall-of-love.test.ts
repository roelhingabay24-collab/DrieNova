import { describe, expect, it } from 'vitest';
import { approvedEntries } from '@/features/catalog/WallOfLove';
// Imported through Vite so it works under jsdom, where import.meta.url is not a file URL.
import shipped from '../public/content/wall.json';

// SYNTHETIC entries for the filter rules. Not testimonials.
const base = { id: 'a', quote: 'Words.', name: 'Test Person', source: 'Community', date: '2026-12-01', consent: true, verified: true };

describe('Wall of Love content rules', () => {
  it('keeps only entries with recorded consent and verification', () => {
    const out = approvedEntries({ entries: [
      base,
      { ...base, id: 'b', consent: false },
      { ...base, id: 'c', verified: false },
      { ...base, id: 'd', consent: 'yes' },
    ] });
    expect(out.map((e) => e.id)).toEqual(['a']);
  });

  it('drops malformed entries and empty quotes, and tolerates a malformed file', () => {
    expect(approvedEntries({ entries: [{ ...base, quote: '   ' }, { ...base, name: 3 }, null, 'x'] })).toEqual([]);
    expect(approvedEntries(null)).toEqual([]);
    expect(approvedEntries({ entries: 'nope' })).toEqual([]);
    expect(approvedEntries([])).toEqual([]);
  });

  it('shows at most 12', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...base, id: String(i) }));
    expect(approvedEntries({ entries: many })).toHaveLength(12);
  });

  it('ships empty: nothing is published until the owner adds approved entries', () => {
    const file: unknown = shipped;
    expect(approvedEntries(file)).toEqual([]);
  });
});
