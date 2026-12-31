import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// SYNTHETIC plans and receiving accounts for the pricing-card layout.
const threePlans = [
  { id: 'p1', slug: 'monthly', name: 'Monthly', description: 'Video tutorials for one month.', price_minor: 99900, duration_days: 30, includes_trade_feed: false, includes_community: true, enabled: true, plan_courses: [] },
  { id: 'p2', slug: 'quarterly', name: 'Quarterly', description: 'Every tutorial for three months.', price_minor: 249900, duration_days: 90, includes_trade_feed: true, includes_community: true, enabled: true, plan_courses: [{ courses: { id: 'c2', title: 'Risk First', status: 'published' } }] },
  { id: 'p3', slug: 'yearly', name: 'Yearly', description: '', price_minor: 1199900, duration_days: 365, includes_trade_feed: true, includes_community: true, enabled: true, plan_courses: [] },
];
const accounts = [{ id: 'a1', label: 'GCash', kind: 'ewallet' }, { id: 'a2', label: 'BDO Savings', kind: 'bank' }];

async function override(page: Page, table: string, body: unknown) {
  await page.route(`https://fixture.supabase.test/rest/v1/${table}**`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
}

test('a signed-in non-member sees the plan as a pricing card with what it includes', async ({ page }) => {
  await mockSupabase(page, { signedIn: true });
  await override(page, 'payment_accounts', accounts);
  await page.goto('/membership');
  await expect(page.getByRole('heading', { name: 'Choose your membership' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join for ₱499' })).toBeVisible();
  await expect(page.getByText('Membership video library')).toBeVisible();
  await expect(page.getByText('New videos every day')).toBeVisible();
  await expect(page.getByText('Risk management lessons')).toBeVisible();
  await expect(page.getByRole('main').getByText('Chart library', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('list', { name: 'Accepted payment accounts' }).getByText('GCash')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How to pay' })).toBeVisible();
  await expect(page.getByText('No membership payments yet')).toHaveCount(0);
});

test('several plans: the lowest price per day is marked best value and each card lists its own courses', async ({ page }) => {
  await mockSupabase(page, { signedIn: true });
  await override(page, 'plans', threePlans);
  await page.goto('/membership');
  const cards = page.getByRole('region', { name: 'Choose your membership' }).getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3 }) });
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: 'Quarterly' }).getByText('Best value')).toBeVisible();
  await expect(page.getByText('Best value')).toHaveCount(1);
  // The journal and community rows are gone (owner, 2026-12-19), so plans differ only by their courses.
  await expect(page.getByText('Not included in this plan')).toHaveCount(0);
  await expect(cards.filter({ has: page.getByRole('heading', { level: 3, name: 'Monthly' }) }).getByText('Risk First')).toHaveCount(0);
  await expect(cards.filter({ hasText: 'Quarterly' }).getByText('Risk First')).toBeVisible();
});

test('an active member gets the renew panel, not the pricing cards', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, member: true });
  await page.goto('/membership');
  await expect(page.getByRole('heading', { name: 'Renew', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Choose your membership' })).toHaveCount(0);
});
