import { describe, expect, it } from 'vitest';
import { cardImage, LARGEST, PAYOUTS } from '@/features/catalog/payouts';

// Vite resolves the files that really ship, so a payout without its card image fails here.
const files = Object.keys(import.meta.glob('../public/media/payouts/*.webp')).map((f) => f.replace('../public', ''));

describe('payout cards', () => {
  it('has a card image in both sizes for every payout, and no unused images', () => {
    const used = PAYOUTS.flatMap((p) => [cardImage(p, 480), cardImage(p, 960)]);
    expect([...used].sort()).toEqual([...files].sort());
  });

  it('records a proof id for every payout, with no payout listed twice', () => {
    expect(new Set(PAYOUTS.map((p) => p.proof)).size).toBe(PAYOUTS.length);
    for (const p of PAYOUTS) expect(p.proof).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('highlights the largest payout', () => {
    expect(PAYOUTS[LARGEST]!.usd).toBe(Math.max(...PAYOUTS.map((p) => p.usd)));
  });
});
