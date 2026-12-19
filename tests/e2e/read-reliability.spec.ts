import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures';

// Synthetic intercepted backend; these checks do not establish hosted RLS behavior.
// Journal switched off (owner, 2026-12-19): its page is kept in code but unreachable.
for (const status of ['open', 'closed'] as const) {
  test.skip(`journal can load older ${status} entries when the first page has no matches`, async ({ page }) => {
    await mockSupabase(page, { signedIn: true, member: true });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const offsets: number[] = [];
    const now = Date.now();
    const rows = Array.from({ length: 11 }, (_, i) => ({
      id: `fixture-journal-${i}`, instrument: i === 10 ? 'OLDER-MATCH' : `RECENT-${i}`,
      direction: 'long', timeframe: '4H', entry_price: '100', target_prices: ['110'], stop_price: '95',
      rationale: 'Synthetic pagination regression fixture', chart_path: null,
      status: i === 10 ? status : status === 'open' ? 'closed' : 'open',
      published_at: new Date(now - i * 60_000).toISOString(), created_at: new Date(now - i * 60_000).toISOString(),
      expires_at: new Date(now + 86_400_000).toISOString(), trade_updates: [],
    }));
    await page.route('https://fixture.supabase.test/rest/v1/trade_posts?**', async (route) => {
      const url = new URL(route.request().url());
      const offset = Number(url.searchParams.get('offset') ?? 0);
      offsets.push(offset);
      await route.fulfill({ json: rows.slice(offset, offset + Number(url.searchParams.get('limit') ?? 11)) });
    });
    await page.goto(`/trades?status=${status}`);
    await expect(page.getByText('No matching loaded journal entries')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear filters', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Load older posts', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Journal entries' }).getByRole('link', { name: /OLDER-MATCH/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load older posts', exact: true })).toHaveCount(0);
    expect(offsets).toEqual([0, 10]);
    // Clear-filter recovery still reveals the already loaded first-page entries.
    await page.goto(`/trades?status=${status}`);
    await expect(page.getByText('No matching loaded journal entries')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await expect(page).toHaveURL(/\/trades$/);
    await expect(page.getByRole('list', { name: 'Journal entries' }).getByRole('link')).toHaveCount(10);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

for (const route of ['/dashboard', '/learn']) {
  for (const table of ['lessons', 'lesson_progress']) {
    test(`${route} exposes ${table} read errors and retries without losing progress`, async ({ page }) => {
      await mockSupabase(page, { signedIn: true, member: true });
      let fail = true;
      await page.route(`https://fixture.supabase.test/rest/v1/${table}?**`, async (request) => {
        if (!fail) return request.fallback();
        return request.fulfill({ status: 403, json: { message: 'Synthetic secondary-read failure' } });
      });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(route);
      await expect(page.getByText('This could not be loaded', { exact: true })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('0 of 0 lessons complete', { exact: true })).toHaveCount(0);
      await expect(page.getByText('0 of 2 lessons complete', { exact: true })).toHaveCount(0);
      fail = false;
      await page.getByRole('button', { name: 'Try again', exact: true }).click();
      await expect(page.getByText('1 of 2 lessons complete', { exact: true })).toBeVisible();
      await expect(page.getByText('This could not be loaded', { exact: true })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}
