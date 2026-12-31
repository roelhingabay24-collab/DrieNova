import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// Synthetic rows. Honor the requested range so fetching the wrong page fails the assertions.
async function range(page: Page, table: string, rows: unknown[]) {
  await page.route('**/rest/v1/' + table + '?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const start = Number(params.get('offset'));
    const data = rows.slice(start, start + Number(params.get('limit')));
    return route.fulfill({ json: data, headers: { 'Access-Control-Expose-Headers': 'Content-Range', 'Content-Range': `${start}-${start + data.length - 1}/${rows.length}` } });
  });
}

test.beforeEach(async ({ page }) => {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
});

test('payments page by status, keeping the filter and search until changed', async ({ page }) => {
  await range(page, 'orders', Array.from({ length: 6 }, (_, i) => ({
    id: 'order-' + i, total_minor: 99900, order_items: [{ title_snapshot: 'Course ' + (i + 1) }],
  })));
  await range(page, 'payment_submissions', Array.from({ length: 11 }, (_, i) => ({
    id: 'submission-' + i, reference_number: 'REF-' + (i + 1), amount_minor: 99900, created_at: '2026-12-01T00:00:00Z',
  })));
  await page.goto('/admin/payments?status=pending&for=other');
  const nav = page.getByRole('navigation', { name: 'List pages' });
  await expect(page.locator('tbody tr')).toHaveCount(5);
  await expect(nav.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await nav.getByRole('button', { name: 'Page 2' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByText('Course 6')).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Next' })).toBeDisabled();
  await expect(page.getByLabel('Payments for')).toHaveValue('other');
  await page.getByRole('button', { name: 'Approved' }).click();
  await expect(page.getByRole('button', { name: 'Open payment REF-1', exact: true })).toBeVisible();
  await page.getByLabel('Payment reference').fill('REF');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/reference=REF/);
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Page 3' }).click();
  await expect(page.getByRole('button', { name: 'Open payment REF-11' })).toBeVisible();
  await expect(page.getByLabel('Payment reference')).toHaveValue('REF');
  await page.getByLabel('Payments for').selectOption('all');
  await expect(nav.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Open payment REF-1', exact: true })).toBeVisible();
});

test('payment setup keeps the edit action on the second page', async ({ page }) => {
  await range(page, 'payment_accounts', Array.from({ length: 21 }, (_, i) => ({
    id: 'method-' + i, label: 'Bank ' + (i + 1), kind: 'bank', account_name: 'Fixture', account_number: '123456', sort_order: i, enabled: true, instructions: '',
  })));
  await page.goto('/admin/payments?view=settings');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Bank 21' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit payment method' })).toBeVisible();
});

test('revenue totals cover all days and changing period resets the page', async ({ page }) => {
  await page.route('**/rest/v1/rpc/admin_revenue_summary**', (r) => r.fulfill({ json: Array.from({ length: 21 }, (_, i) => ({
    day: '2026-12-' + (i + 10), paid_orders: 2, gross_minor: 10000, discount_minor: 0,
  })) }));
  await page.goto('/admin/revenue');
  await page.getByRole('button', { name: 'Page 2' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('dd').getByText('42', { exact: true })).toBeVisible();
  await page.getByText('Last 90 days', { exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(20);
});
