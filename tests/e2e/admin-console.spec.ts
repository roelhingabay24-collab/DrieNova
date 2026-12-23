import { expect, test } from '@playwright/test';
import { mockSupabase, USER_ID } from './fixtures';

const staff = { signedIn: true, admin: true, aal: 'aal2' } as const;
const now = new Date().toISOString();
const row = (n: number, status: string) => ({
  id: `pay-${n}`, order_id: `b530000${n}-0000-4000-8000-000000000001`, user_id: USER_ID, status, reference_number: `BANK-${n}`, amount_minor: n === 2 ? 49000 : 49900,
  paid_on: now, created_at: now, receipt_path: 'fixtures/r.pdf', remarks: null, review_note: null, reviewed_at: null, account_snapshot: { label: 'Fixture wallet', account_number: '123456' }, payment_accounts: null,
  orders: { id: `b530000${n}-0000-4000-8000-000000000001`, status: status === 'approved' ? 'paid' : 'pending', total_minor: 49900, order_items: [{ title_snapshot: 'Monthly membership' }] },
});

test('payments are reviewed beside the list on wide screens and in a dialog on small ones', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockSupabase(page, staff);
  await page.route('**/rest/v1/rpc/admin_work_queue', (route) => route.fulfill({ json: { reviews: 2, requests: 1, expiring_setups: 0, reports: 0, pending_orders: 0 } }));
  await page.route('**/rest/v1/payment_submissions?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const status = params.get('status')?.slice(3) ?? (params.get('id') === 'eq.pay-3' ? 'approved' : 'submitted');
    const rows = status === 'approved' ? [row(3, status), row(4, status)] : [row(1, status), row(2, status)];
    const id = params.get('id')?.slice(3);
    return route.fulfill({ json: id ? rows.find((r) => r.id === id) : rows });
  });
  await page.route('**/storage/v1/object/sign/payment-receipts/**', (route) => route.fulfill({ json: { signedURL: '/object/sign/payment-receipts/r.pdf?token=fixture' } }));
  const reviews: unknown[] = [];
  await page.route('**/rest/v1/rpc/admin_review_payment', (route) => { reviews.push(route.request().postDataJSON()); return route.fulfill({ status: 204 }); });
  await page.goto('/admin/payments');
  const table = page.getByRole('table', { name: 'Payment submissions' });
  await expect(table.getByText('Expected ₱499.00')).toHaveCount(1);
  const panel = page.getByRole('dialog', { name: 'Payment review' });
  const first = page.getByRole('button', { name: 'Open payment BANK-1' });
  await first.click();
  await expect(panel.getByText('The amounts match')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Approve' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(first).toBeFocused();
  // A payment whose amount differs can be rejected, never approved.
  await page.getByRole('button', { name: 'Open payment BANK-2' }).click();
  await expect(panel.getByText('Differs by ₱9.00')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await expect(page.getByRole('link', { name: 'Payments 2 waiting' })).toBeVisible();
    // The list stays usable, and choosing another row swaps the details.
    await first.click();
    await expect(panel.getByText('The amounts match')).toBeVisible();
    // A half-written refund is never lost by clicking elsewhere.
    await page.getByRole('button', { name: 'Approved', exact: true }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole('button', { name: 'Open payment BANK-3' }).click();
    await panel.getByRole('button', { name: 'Record refund' }).click();
    await panel.getByLabel('Refund reference').fill('REF-9');
    const discard = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
    await page.getByRole('button', { name: 'Open payment BANK-4' }).click();
    await discard.getByRole('button', { name: 'Keep editing' }).click();
    await expect(panel.getByLabel('Refund reference')).toHaveValue('REF-9');
    await page.getByRole('button', { name: /^To review/ }).click();
    await discard.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(/status=submitted/);
  } else {
    await page.keyboard.press('Escape');
  }
  await first.click();
  await panel.getByRole('button', { name: 'Approve' }).click();
  await expect(panel.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  await panel.getByLabel(/^Reason for/).fill('Matches the statement');
  await panel.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Payment approved and access granted.')).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(reviews).toEqual([{ p_submission_id: 'pay-1', p_approve: true, p_note: 'Matches the statement' }]);
});

test('member access that fails to load is an error, not an empty list', async ({ page }) => {
  await mockSupabase(page, staff);
  await page.route('**/rest/v1/rpc/admin_find_user', (route) => route.fulfill({ json: [{ id: 'u-1', email: 'joined@example.test', display_name: 'Joined', status: 'active', invited: true }] }));
  await page.route(/\/rest\/v1\/entitlements\?/, (route) => route.fulfill({ status: 400, json: { message: 'Fixture unavailable' } }));
  await page.goto('/admin/members');
  await page.getByRole('textbox', { name: /^Email or name/ }).fill('joined');
  await page.keyboard.press('Enter');
  await page.getByRole('listitem').filter({ hasText: 'joined@example.test' }).getByRole('button').click();
  await expect(page.getByText('This could not be loaded')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Grant access manually')).toHaveCount(0);
});
