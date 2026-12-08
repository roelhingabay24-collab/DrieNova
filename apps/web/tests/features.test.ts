import { afterEach, describe, expect, it } from 'vitest';
import { buildCertificateSvg, certificateId } from '@/features/learning/CertificateDialog';
import { formatTimestamp, loadLessonNotes, loadPlaybackSpeed, saveLessonNotes, savePlaybackSpeed } from '@/features/learning/lessonNotes';
import { buildStudyTracks } from '@/features/learning/tracks';
import { calculatePositionRisk } from '@/features/tools/riskCalc';
import { summarizeJournal } from '@/features/trades/analytics';
import type { TradeWithUpdates } from '@/features/trades/queries';

afterEach(() => {
  window.localStorage.clear();
});

describe('risk calculator (#5)', () => {
  it('calculates long sizing, R:R, and breakeven win rate accurately', () => {
    const res = calculatePositionRisk({ balance: 100_000, riskPercent: 1, entry: 100, stop: 95, target: 115 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe('long');
    expect(res.data.riskAmount).toBe(1000);
    expect(res.data.positionUnits).toBe(200);
    expect(res.data.positionValue).toBe(20_000);
    expect(res.data.rewardRiskRatio).toBe(3);
    expect(res.data.breakevenWinRatePct).toBeCloseTo(25, 4);
    expect(res.data.targetInvalid).toBe(false);
  });

  it('infers short direction and flags target on the wrong side', () => {
    const res = calculatePositionRisk({ balance: 10_000, riskPercent: 2, entry: 100, stop: 105, target: 110 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.direction).toBe('short');
    expect(res.data.targetInvalid).toBe(true);
    expect(res.data.rewardRiskRatio).toBeNull();
  });

  it('rejects equal entry and stop-loss', () => {
    const res = calculatePositionRisk({ balance: 10_000, riskPercent: 1, entry: 50, stop: 50 });
    expect(res.ok).toBe(false);
  });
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
