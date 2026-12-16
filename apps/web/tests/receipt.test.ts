import { describe, expect, it } from 'vitest';
import { MAX_RECEIPT_BYTES, MAX_RECEIPT_SOURCE_BYTES, planReceipt } from '@/features/payments/prepareReceipt';
import { paymentError } from '@/features/payments/provider';

const MB = 1024 * 1024;

describe('receipt plan (1 MB limit)', () => {
  it('keeps the 1 MB limit the database enforces', () => {
    expect(MAX_RECEIPT_BYTES).toBe(1048576);
  });

  it('accepts each allowed type at exactly 1 MB without changing it', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']) {
      expect(planReceipt({ type, size: MB })).toEqual({ ok: true, shrink: false });
    }
  });

  it('shrinks an image just over 1 MB instead of refusing it', () => {
    expect(planReceipt({ type: 'image/png', size: MB + 1 })).toEqual({ ok: true, shrink: true });
  });

  it('refuses a PDF over 1 MB, because it cannot be shrunk in the browser', () => {
    const plan = planReceipt({ type: 'application/pdf', size: MB + 1 });
    expect(plan.ok).toBe(false);
  });

  it('refuses very large images before decoding them', () => {
    expect(planReceipt({ type: 'image/jpeg', size: MAX_RECEIPT_SOURCE_BYTES + 1 }).ok).toBe(false);
  });

  it('refuses other types, including an empty type', () => {
    for (const type of ['image/svg+xml', 'image/heic', 'text/html', '']) expect(planReceipt({ type, size: 10 }).ok).toBe(false);
  });

  it('shows plain text for the server refusals', () => {
    expect(paymentError('receipt_too_large')).toMatch(/1 MB/);
    expect(paymentError('receipt_type_invalid')).toMatch(/PNG, JPG, WebP or PDF/);
  });
});
