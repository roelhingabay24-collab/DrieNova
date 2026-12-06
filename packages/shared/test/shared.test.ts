import { describe, expect, it } from 'vitest';
import {
  formatDateTime, formatMinor, formatPrice, parsePesoToMinor, parsePrice, safeRedirectPath, summarizeMembership, tradeWindow,
  validateInstrument, validatePromoCode,
} from '../src';

describe('money', () => {
  it('formats centavos as pesos', () => {
    expect(formatMinor(149900)).toBe('₱1,499.00');
    expect(formatMinor(5)).toBe('₱0.05');
    expect(formatPrice(49900)).toBe('₱499');
    expect(formatPrice(149900)).toBe('₱1,499');
    expect(formatPrice(49950)).toBe('₱499.50');
  });
  it('refuses fractional minor units', () => {
    expect(() => formatMinor(1.5)).toThrow();
  });
  it('parses admin input without floating point drift', () => {
    expect(parsePesoToMinor('1,499')).toBe(149900);
    expect(parsePesoToMinor('₱ 1499.5')).toBe(149950);
    expect(parsePesoToMinor('0.29')).toBe(29);
    for (const bad of ['', '-1', '1.999', 'abc', '1e3']) expect(parsePesoToMinor(bad)).toBeNull();
  });
});

describe('time', () => {
  it('displays UTC instants in Manila time', () => {
    expect(formatDateTime('2026-12-06T16:30:00Z')).toMatch(/Dec 7, 2026.*12:30.*AM PHT/);
  });
});

describe('tradeWindow', () => {
  const published = '2026-12-01T00:00:00Z';
  const expires = '2026-12-31T00:00:00Z';
  it('reports remaining fraction and days', () => {
    const w = tradeWindow(published, expires, new Date('2026-12-16T00:00:00Z'));
    expect(w.state).toBe('visible');
    expect(w.remaining).toBeCloseTo(0.5);
    expect(w.daysLeft).toBe(15);
  });
  it('is expired exactly at expires_at (matches the database predicate)', () => {
    expect(tradeWindow(published, expires, new Date(expires)).state).toBe('expired');
  });
  it('treats unpublished posts as drafts', () => {
    expect(tradeWindow(null, null).state).toBe('draft');
  });
});

describe('summarizeMembership', () => {
  const now = new Date('2026-12-06T00:00:00Z');
  it('joins contiguous renewals into one active run', () => {
    const s = summarizeMembership([
      { starts_at: '2026-11-20T00:00:00Z', ends_at: '2026-12-20T00:00:00Z', revoked_at: null },
      { starts_at: '2026-12-20T00:00:00Z', ends_at: '2027-01-19T00:00:00Z', revoked_at: null },
    ], now);
    expect(s).toEqual({ state: 'active', activeUntil: '2027-01-19T00:00:00.000Z', lastEndedAt: null });
  });
  it('flags memberships ending within five days', () => {
    expect(summarizeMembership([{ starts_at: '2026-11-08T00:00:00Z', ends_at: '2026-12-08T00:00:00Z', revoked_at: null }], now).state).toBe('ending_soon');
  });
  it('ignores revoked periods and reports expiry', () => {
    const s = summarizeMembership([
      { starts_at: '2026-10-01T00:00:00Z', ends_at: '2026-10-31T00:00:00Z', revoked_at: null },
      { starts_at: '2026-11-20T00:00:00Z', ends_at: '2026-12-20T00:00:00Z', revoked_at: '2026-11-25T00:00:00Z' },
    ], now);
    expect(s).toEqual({ state: 'expired', activeUntil: null, lastEndedAt: '2026-10-31T00:00:00.000Z' });
  });
  it('returns none without history', () => {
    expect(summarizeMembership([], now).state).toBe('none');
  });
});

describe('validation', () => {
  it('accepts tickers and promo codes matching the DB constraints', () => {
    expect(validateInstrument('EUR/USD')).toBeNull();
    expect(validateInstrument('btcusdt')).not.toBeNull();
    expect(validatePromoCode('LAUNCH-20')).toBeNull();
    expect(validatePromoCode('x')).not.toBeNull();
  });
  it('keeps decimal prices as strings', () => {
    expect(parsePrice('64,000.12345678')).toBe('64000.12345678');
    expect(parsePrice('0')).toBeNull();
    expect(parsePrice('1.123456789')).toBeNull();
  });
  it('allows only same-site redirect paths', () => {
    expect(safeRedirectPath('/courses/x')).toBe('/courses/x');
    for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', null]) expect(safeRedirectPath(bad)).toBe('/dashboard');
  });
});
