import { describe, expect, it } from 'vitest';
import { axisTop, fillDays } from '@/features/admin/RevenueChart';
import { waited } from '@/features/admin/shared';

describe('admin revenue chart', () => {
  const now = Date.parse('2026-12-10T17:00:00Z'); // already 11 December in Manila
  it('uses Manila days, keeps days without a sale and includes the partial first day', () => {
    const sale = { day: '2026-12-11', paid_orders: 1, gross_minor: 49900, discount_minor: 0 };
    const first = { day: '2026-12-04', paid_orders: 2, gross_minor: 99800, discount_minor: 0 };
    const days = fillDays([first, sale], 7, now);
    expect(days).toHaveLength(8);
    expect(days[0]).toEqual(first);
    expect(days.at(-1)).toEqual(sale);
    expect(days[1]).toEqual({ day: '2026-12-05', paid_orders: 0, gross_minor: 0, discount_minor: 0 });
  });
  it('rounds the axis up to a readable amount that no bar exceeds', () => {
    expect([0, 49900, 100000, 449600, 1000100].map(axisTop)).toEqual([100, 50000, 100000, 500000, 2000000]);
  });
});

it('says how long something has waited', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  expect(['2026-12-10T11:40:00Z', '2026-12-10T11:00:00Z', '2026-12-10T02:00:00Z', '2026-12-09T11:00:00Z', '2026-12-07T11:00:00Z'].map((iso) => waited(iso, now)))
    .toEqual(['Just now', '1 hour ago', '10 hours ago', '1 day ago', '3 days ago']);
});
