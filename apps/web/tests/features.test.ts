import { afterEach, describe, expect, it } from 'vitest';
import { buildCertificateSvg, certificateId } from '@/features/learning/CertificateDialog';
import { formatTimestamp, loadLessonNotes, loadPlaybackSpeed, saveLessonNotes, savePlaybackSpeed } from '@/features/learning/lessonNotes';
import { buildStudyTracks } from '@/features/learning/tracks';
import { normalizeChartSymbol, type LibraryChart } from '@drienova/shared';
import { validateChartForm } from '@/features/admin/AdminCharts';
import { chartSourceError, fitWithin } from '@/features/charts/prepareChartImage';
import { chartFileName, chartLessonHref } from '@/features/charts/queries';
import { initials } from '@/features/membership/AccountPage';
import { validatePasswordChange } from '@/features/membership/ChangePasswordForm';
import { summarizeJournal } from '@/features/trades/analytics';
import type { TradeWithUpdates } from '@/features/trades/queries';

afterEach(() => {
  window.localStorage.clear();
});

describe('journal outcome analytics (#7)', () => {
  it('aggregates counts, outcomes, average planned R:R, and top instruments', () => {
    const trades: TradeWithUpdates[] = [
      {
        id: 't1', instrument: 'BTCUSDT', direction: 'long', timeframe: '4H',
        entry_price: '100', target_prices: ['120'], stop_price: '90',
        rationale: 'Test', chart_path: null, status: 'open',
        published_at: '2026-12-01T00:00:00Z', expires_at: '2026-12-31T00:00:00Z', created_at: '2026-12-01T00:00:00Z',
        trade_updates: [],
      },
      {
        id: 't2', instrument: 'BTCUSDT', direction: 'short', timeframe: '1H',
        entry_price: '100', target_prices: ['90'], stop_price: '110',
        rationale: 'Test', chart_path: null, status: 'closed',
        published_at: '2026-12-02T00:00:00Z', expires_at: '2026-12-31T00:00:00Z', created_at: '2026-12-02T00:00:00Z',
        trade_updates: [{ id: 'u1', trade_id: 't2', kind: 'outcome', outcome: 'target_hit', notes: 'Hit', created_at: '2026-12-03T00:00:00Z' }],
      },
    ];
    const summary = summarizeJournal(trades);
    expect(summary.total).toBe(2);
    expect(summary.open).toBe(1);
    expect(summary.closed).toBe(1);
    expect(summary.outcomeTotal).toBe(1);
    expect(summary.outcomes.target_hit).toBe(1);
    expect(summary.avgPlannedRR).toBeCloseTo(1.5, 4);
    expect(summary.topInstruments[0]).toEqual({ instrument: 'BTCUSDT', count: 2 });
  });
});

describe('lesson notes & playback speed (#1, #4)', () => {
  it('formats timestamps and stores sorted per-user notes and speed', () => {
    expect(formatTimestamp(65)).toBe('01:05');
    expect(formatTimestamp(3661)).toBe('1:01:01');
    savePlaybackSpeed(1.5);
    expect(loadPlaybackSpeed()).toBe(1.5);

    saveLessonNotes('u1', 'l1', [
      { id: 'b', seconds: 120, text: 'Second note', createdAt: '2026-12-08T00:00:00Z' },
      { id: 'a', seconds: 15, text: 'First note', createdAt: '2026-12-08T00:01:00Z' },
    ]);
    const loaded = loadLessonNotes('u1', 'l1');
    expect(loaded.map((n) => n.id)).toEqual(['a', 'b']);
    expect(loadLessonNotes('u2', 'l1')).toEqual([]);
  });
});

describe('certificates (#2) & study tracks (#3)', () => {
  it('generates deterministic verification IDs and escapes XML safely in SVG output', () => {
    const id1 = certificateId('user-1', 'course-1');
    const id2 = certificateId('user-1', 'course-1');
    expect(id1).toMatch(/^DN-CERT-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(id1).toBe(id2);
    const svg = buildCertificateSvg({
      recipientName: 'Ana <script>',
      courseTitle: 'Price & Action',
      issuedDate: 'December 8, 2026',
      verificationId: id1,
    });
    expect(svg).toContain('Ana &lt;script&gt;');
    expect(svg).toContain('Price &amp; Action');
  });

  it('groups courses into tracks and computes next step accurately', () => {
    const tracks = buildStudyTracks([
      { id: 'c1', slug: 'price-action-101', title: 'Price Action 101', summary: 'Foundations', source: 'purchase', lessonCount: 4, completed: 2, nextLessonId: 'l3' },
      { id: 'c2', slug: 'risk-framework', title: 'Risk Sizing', summary: 'Execution', source: 'membership', lessonCount: 2, completed: 2, nextLessonId: 'l1' },
    ]);
    expect(tracks).toHaveLength(2);
    expect(tracks[0]?.percent).toBe(50);
    expect(tracks[0]?.nextAction).toEqual({ label: 'Continue track', to: '/courses/price-action-101/lessons/l3' });
    expect(tracks[1]?.percent).toBe(100);
    expect(tracks[1]?.nextAction.label).toBe('Review track');
  });
});

describe('account password change validation', () => {
  const ok = { current: 'old-password-1', next: 'new-password-22', confirm: 'new-password-22' };
  it('accepts a valid change', () => expect(validatePasswordChange(ok)).toEqual({}));
  it('requires the current password', () => expect(validatePasswordChange({ ...ok, current: '' }).current).toMatch(/current password/));
  it('enforces the 10-character minimum', () => expect(validatePasswordChange({ ...ok, next: 'short', confirm: 'short' }).next).toMatch(/10/));
  it('refuses reusing the current password', () => expect(validatePasswordChange({ ...ok, next: ok.current, confirm: ok.current }).next).toMatch(/different/));
  it('requires a matching confirmation', () => {
    expect(validatePasswordChange({ ...ok, confirm: 'new-password-23' }).confirm).toMatch(/do not match/);
    expect(validatePasswordChange({ ...ok, confirm: '' }).confirm).toMatch(/again/);
  });
});

describe('account initials', () => {
  it('uses two initials for two words, else one letter', () => {
    expect(initials('Ana Reyes')).toBe('AR');
    expect(initials('roelpogi1234')).toBe('R');
    expect(initials('ana.reyes@example.test')).toBe('AR');
    expect(initials('')).toBe('?');
  });
});

describe('chart library helpers', () => {
  it('shrinks large charts to 2000 px on the long side and never enlarges small ones', () => {
    expect(fitWithin(4000, 2500)).toEqual({ width: 2000, height: 1250 });
    expect(fitWithin(1200, 3000)).toEqual({ width: 800, height: 2000 });
    expect(fitWithin(1280, 720)).toEqual({ width: 1280, height: 720 });
  });
  it('accepts only PNG, JPEG and WebP sources under 15 MB', () => {
    expect(chartSourceError({ type: 'image/png', size: 1_000_000 })).toBeNull();
    expect(chartSourceError({ type: 'image/gif', size: 1000 })).toMatch(/PNG, JPEG or WebP/);
    expect(chartSourceError({ type: 'image/jpeg', size: 20 * 1024 * 1024 })).toMatch(/15 MB/);
  });
  it('normalises symbols and validates the admin form', () => {
    expect(normalizeChartSymbol(' eur/usd ')).toBe('EUR/USD');
    expect(validateChartForm({ title: 'Clean retest', symbol: 'btcusdt', image_path: null }, true)).toEqual({ title: null, symbol: null, image: null });
    const bad = validateChartForm({ title: 'ab', symbol: 'EUR USD!', image_path: null }, false);
    expect(bad.title).toMatch(/3 to 120/);
    expect(bad.symbol).toMatch(/letters, numbers/);
    expect(bad.image).toMatch(/image/);
  });
  it('builds a readable download name and the related lesson link', () => {
    const chart = { id: 'c1', symbol: 'EUR/USD', timeframe: '1H', title: 'Liquidity sweep & reclaim!', image_path: 'library/x.webp',
      lessons: { id: 'l9', title: 'Sweeps', chapters: { courses: { slug: 'price-action-101' } } } } as LibraryChart;
    expect(chartFileName(chart)).toBe('EURUSD-1H-liquidity-sweep-reclaim.webp');
    expect(chartFileName({ ...chart, image_path: 'library/x.jpg' })).toMatch(/\.jpg$/);
    expect(chartLessonHref(chart)).toBe('/courses/price-action-101/lessons/l9');
    expect(chartLessonHref({ ...chart, lessons: null })).toBeNull();
  });
});
