import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

const screenshots = 'output/app-scroll';

async function reachEnd(page: Page) {
  await page.getByRole('main').focus();
  await page.keyboard.press('End');
}

async function bottomEdge(page: Page, target: Locator) {
  return target.evaluate((node, height) => {
    const mobileNav = document.querySelector('[aria-label="Member (mobile)"]');
    const navBounds = mobileNav?.getBoundingClientRect();
    const limit = navBounds && navBounds.height > 0 ? navBounds.top : height;
    return Math.floor(limit - node.getBoundingClientRect().bottom);
  }, page.viewportSize()!.height);
}

test.beforeEach(async ({ page }, { project }) => {
  if (project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('drienova-theme', 'light'));
});

test('the last audit detail is reachable at normal zoom with the keyboard', async ({ page }, { project }) => {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.route('**/rest/v1/audit_logs?**', (route) => route.fulfill({ json: Array.from({ length: 18 }, (_, i) => ({
    id: 18 - i, actor_id: null, action: 'update', entity_type: 'settings', entity_id: `fixture-setting-${i + 1}`,
    reason: i === 17 ? 'Last audit row' : `Fixture audit row ${i + 1}`, created_at: '2026-12-07T03:00:00Z',
    changes: { value: i === 17 ? 'Final audit detail' : 'Fixture value' },
  })) }));
  await page.goto('/admin/audit');
  const last = page.locator('summary').filter({ hasText: 'Last audit row' });
  await expect(last).toBeAttached();
  await reachEnd(page);
  const before = process.env.DRIENOVA_SCROLL_BASELINE === '1';
  if (before) await page.screenshot({ path: `${screenshots}/before-audit-${project.name}.png` });
  await expect.poll(() => bottomEdge(page, last)).toBeGreaterThanOrEqual(0);
  if (!before) await page.screenshot({ path: `${screenshots}/after-audit-${project.name}.png` });
  await last.click();
  const detail = page.getByText('Final audit detail', { exact: true });
  await expect(detail).toBeVisible();
  await reachEnd(page);
  await expect.poll(() => bottomEdge(page, detail)).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: `${screenshots}/after-detail-${project.name}.png` });
  if (project.name === 'desktop') {
    await page.setViewportSize({ width: 1900, height: 902 });
    const main = page.getByRole('main');
    await expect(main).toHaveCSS('overscroll-behavior-y', 'none');
    const region = (await main.boundingBox())!;
    expect(region.y + region.height).toBeLessThanOrEqual(902);
    await page.mouse.move(region.x + region.width / 2, region.y + region.height / 2);
    await page.mouse.wheel(0, 5000);
    await expect.poll(() => bottomEdge(page, detail)).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `${screenshots}/after-detail-wide.png` });
    await page.setViewportSize({ width: 1366, height: 640 });
    await reachEnd(page);
    await expect.poll(() => bottomEdge(page, detail)).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `${screenshots}/after-detail-short.png` });
  }
  expect(errors).toEqual([]);
});

test('the last member order and pagination stay above the mobile navigation', async ({ page }, { project }) => {
  await mockSupabase(page, { signedIn: true, member: true });
  await page.route('**/rest/v1/orders?**', (route) => route.fulfill({ json: Array.from({ length: 16 }, (_, index) => ({
    id: `fixture-order-${index + 1}`, status: 'paid', provider: 'manual', total_minor: 49900, discount_minor: 0,
    order_items: [{ title_snapshot: `Fixture order ${index + 1}` }], payment_submissions: [], created_at: '2026-12-07T03:00:00Z',
  })) }));
  await page.goto('/account');
  const pages = page.getByRole('navigation', { name: 'Order pages' });
  await expect(pages).toBeAttached();
  await reachEnd(page);
  const before = process.env.DRIENOVA_SCROLL_BASELINE === '1';
  if (before) await page.screenshot({ path: `${screenshots}/before-orders-${project.name}.png` });
  await expect.poll(() => bottomEdge(page, pages)).toBeGreaterThanOrEqual(8);
  if (!before) await page.screenshot({ path: `${screenshots}/after-orders-${project.name}.png` });
  await pages.getByRole('button', { name: 'Next' }).click();
  await expect(pages.getByText('Page 2')).toBeVisible();
});

test('public content can reach its footer', async ({ page }, { project }) => {
  await mockSupabase(page);
  await page.goto('/pricing');
  const footer = page.getByRole('navigation', { name: 'Legal' });
  await expect(footer).toBeAttached();
  await reachEnd(page);
  await expect.poll(() => bottomEdge(page, footer)).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: `${screenshots}/after-public-${project.name}.png` });
});
