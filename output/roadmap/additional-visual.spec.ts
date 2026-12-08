import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from '../../tests/e2e/fixtures';

const screenshot = (page: Page, subject: string, target: string) =>
  page.screenshot({ path: `output/roadmap/after-${subject}-${target}.png` });
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
}

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('staff inspect a post without fetching bodies and media in the summary list', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  let opened = 0;
  page.on('request', (request) => {
    const { pathname, searchParams } = new URL(request.url());
    if (!pathname.endsWith('/community_posts')) return;
    if (searchParams.has('id')) opened++;
    else {
      expect(searchParams.get('select')).not.toContain('body');
      expect(searchParams.get('select')).not.toContain('media');
    }
  });
  await page.goto('/admin/community');
  await expect(page.getByRole('table', { name: 'Community posts' })).toBeVisible();
  expect(opened).toBe(0);
  await noOverflow(page);
  await screenshot(page, 'community-table', info.project.name);
  await page.getByRole('button', { name: 'Open Weekly market structure review' }).click();
  const dialog = page.getByRole('dialog', { name: 'Community post' });
  await expect(dialog.getByText(/the retest looked clean/)).toBeVisible();
  expect(opened).toBe(1);
  await noOverflow(page);
  await screenshot(page, 'community-post', info.project.name);
  await dialog.getByRole('button', { name: 'Comments', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Hide comments', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit post' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('buyers can see the published courses and their plan benefits', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true, member: true });
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.route('**/rest/v1/plans?**', (route) => route.fulfill({ json: [{
    id: 'p1', slug: 'monthly', name: 'Monthly membership', plan_courses: [
      { courses: { title: 'Risk First', status: 'published' } }, { courses: { title: 'Draft course', status: 'draft' } },
    ], price_minor: 49900, duration_days: 30, includes_trade_feed: true, includes_community: true, enabled: true,
  }] }));
  await page.addInitScript(() => localStorage.setItem('drienova-theme', 'light'));
  await page.goto('/pricing');
  await expect(page.getByText('Risk First', { exact: true })).toBeVisible();
  await expect(page.getByText('Draft course', { exact: true })).toHaveCount(0);
  await noOverflow(page);
  await screenshot(page, 'pricing-benefits', info.project.name);
  await page.goto('/membership');
  await page.locator('summary').filter({ hasText: 'Included benefits' }).click();
  await expect(page.getByText('Risk First, while your membership is active').last()).toBeVisible();
  await noOverflow(page);
  await screenshot(page, 'membership-benefits', info.project.name);
  expect(errors).toEqual([]);
});
