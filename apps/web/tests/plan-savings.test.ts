import { describe, expect, it } from 'vitest';
import { planSavings } from '@/features/membership/PricingCards';

const monthly = { id: 'm', name: 'Membership', price_minor: 99_900, duration_days: 30 };
const yearly = { id: 'y', name: 'Yearly', price_minor: 249_900, duration_days: 365 };

describe('planSavings', () => {
  it('prices the same days with the costlier plan: 13 × ₱999 covers 365 days', () => {
    expect(planSavings(yearly, [monthly, yearly])).toEqual({ than: 'Membership', thanPrice: 99_900, periods: 13, total: 1_298_700, amount: 1_048_800 });
  });
  it('shows nothing when there is no other plan or no real saving', () => {
    expect(planSavings(yearly, [yearly])).toBeNull();
    expect(planSavings({ ...yearly, price_minor: 1_400_000 }, [monthly, { ...yearly, price_minor: 1_400_000 }])).toBeNull();
  });
  it('stays in whole centavos', () => {
    const odd = { id: 'o', name: 'Odd', price_minor: 33_333, duration_days: 7 };
    expect(Number.isInteger(planSavings(yearly, [odd, yearly])!.amount)).toBe(true);
  });
});
