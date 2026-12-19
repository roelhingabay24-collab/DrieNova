import { expect, test, type Page } from '@playwright/test';
import { fixtureSession, mockSupabase, USER_ID } from './fixtures';

const staff = { signedIn: true, admin: true, aal: 'aal2' } as const;
const member = { signedIn: true, member: true } as const;
const orderId = 'b5300000-0000-4000-8000-000000000001';
const proofId = 'b5300000-0000-4000-8000-000000000002';
const now = new Date().toISOString();
const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `output/roadmap/after-${name}-${project}.png` });
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => ({
    width: document.documentElement.scrollWidth, left: window.visualViewport?.pageLeft ?? 0,
  }))).toEqual({ width: page.viewportSize()!.width, left: 0 });
}

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('work queue retries and opens targeted reviews with a receipt fetched on demand', async ({ page }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, staff);
  let available = false;
  await page.route('**/rest/v1/rpc/admin_work_queue', (route) => available
    ? route.fulfill({ json: { reviews: 1, requests: 0, expiring_setups: 0, reports: 0, revenue: 0, orders: 0, pending_orders: 1, courses: 0, trades: 0 } })
    : route.fulfill({ status: 503, json: { message: 'Fixture unavailable' } }));
  let detailCount = 0;
  let signCount = 0;
  let refunded = false;
  const row = { id: proofId, order_id: orderId, reference_number: 'BANK-301', amount_minor: 49900, created_at: now };
  await page.route('**/rest/v1/payment_submissions?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const detail = params.get('id') === `eq.${proofId}`;
    if (!detail) {
      expect(params.get('select')).not.toContain('receipt_path');
      return route.fulfill({ json: params.get('status') === 'eq.rejected' ? [] : [{ ...row, orders: { status: refunded ? 'refunded' : 'paid' } }] });
    }
    detailCount++;
    return route.fulfill({ json: {
      ...row, status: 'approved', receipt_path: 'fixtures/transfer.png', user_id: USER_ID, paid_on: now,
      orders: { id: orderId, total_minor: 49900, status: refunded ? 'refunded' : 'paid', order_items: [{ title_snapshot: 'Monthly membership' }] },
      account_snapshot: { label: 'Fixture wallet', account_number: '123456' }, remarks: 'Fixture transfer', review_note: 'Verified on the statement',
    } });
  });
  await page.route('**/storage/v1/object/sign/payment-receipts/**', (route) => {
    signCount++;
    return route.fulfill({ json: { signedURL: '/object/sign/payment-receipts/fixture.png?token=fixture' } });
  });
  await page.route('**/storage/v1/object/sign/payment-receipts/fixture.png?token=fixture', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" rx="12" fill="#ebf1ff"/><text x="22" y="66" font-size="19" fill="#173568">Fixture transfer</text><text x="22" y="110" font-size="23" fill="#173568">PHP 499.00</text></svg>',
  }));
  await page.route('**/rest/v1/rpc/admin_record_manual_refund', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_order_id: orderId, p_reference: 'REF-301', p_reason: 'Refund confirmed by bank' });
    refunded = true;
    return route.fulfill({ json: 'recorded' });
  });

  await page.goto('/admin');
  await expect(page.getByText('Unavailable', { exact: true }).first()).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: /Payments to review 1/ })).toBeVisible();
  await shot(page, 'overview', info.project.name);
  await page.getByRole('link', { name: /Payments to review/ }).click();
  await expect(page).toHaveURL(/status=submitted/);
  await expect(page.getByRole('table', { name: 'Payment submissions' })).toBeVisible();
  expect(detailCount).toBe(0);
  expect(signCount).toBe(0);
  await page.getByRole('button', { name: 'Approved', exact: true }).click();
  await page.getByRole('button', { name: 'Open payment BANK-301' }).click();
  const dialog = page.getByRole('dialog', { name: 'Payment review' });
  await expect(dialog.getByText('Fixture wallet')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Open original receipt' })).toBeVisible();
  expect(detailCount).toBe(1);
  expect(signCount).toBe(1);
  await noOverflow(page);
  await shot(page, 'payment-review', info.project.name);
  await dialog.getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog.getByRole('button', { name: 'Record refund' })).toBeDisabled();
  await dialog.getByLabel('Refund reference').fill('REF-301');
  await dialog.getByLabel('Reason for refund').fill('Refund confirmed by bank');
  await dialog.getByLabel('I already sent the full refund outside DrieNova').check();
  await dialog.getByRole('button', { name: 'Record refund' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Refund recorded and the access from this order revoked.')).toBeVisible();
  await expect(page.getByText('Refunded', { exact: false }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Payment setup' }).click();
  await page.getByRole('button', { name: 'Add method' }).click();
  const method = page.getByRole('dialog', { name: 'Add payment method' });
  const addMethod = method.getByRole('button', { name: 'Add method' });
  await expect(addMethod).toBeInViewport({ ratio: 1 });
  const frame = (await method.boundingBox())!;
  const action = (await addMethod.boundingBox())!;
  expect(action.y + action.height).toBeLessThanOrEqual(frame.y + frame.height - 8);
  await noOverflow(page);
  await shot(page, 'payment-method', info.project.name);
  await method.getByLabel(/^Name shown to buyers/).fill('Draft Wallet');
  await method.getByRole('button', { name: 'Cancel' }).click();
  const confirm = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
  await expect(confirm).toBeVisible();
  await shot(page, 'discard-confirm', info.project.name);
  await confirm.getByRole('button', { name: 'Keep editing' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(method).toBeVisible();
  await method.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('dialog', { name: 'Discard unsaved changes?' }).getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('staff can open plan course selection and replace one expired setup', async ({ page }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, staff);
  const expired = { id: 'old-setup', email: 'fixture-recipient@example.test', note: '', expires_at: '2020-01-01T00:00:00Z', created_at: now, used_at: null, revoked_at: null, role: null, requires_password_setup: true };
  await page.route('**/rest/v1/invitations?**', (route) => route.fulfill({ json: [expired] }));
  await page.route('**/rest/v1/rpc/admin_replace_account_setup', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_setup_id: expired.id });
    return route.fulfill({ json: { setup_id: 'new-fixture-id', temporary_password: 'synthetic-fixture-password', email: expired.email, role: 'member', display_name: 'Fixture recipient', expires_at: now } });
  });
  await page.route('**/rest/v1/rpc/admin_set_plan_courses', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_plan_id: 'p1', p_course_ids: ['c1000000-0000-4000-8000-000000000001'], p_expected: [] });
    return route.fulfill({ status: 204 });
  });
  await page.goto('/admin/plans');
  await page.getByRole('button', { name: 'Edit Monthly membership' }).click();
  await page.getByRole('button', { name: 'Manage included courses' }).click();
  await page.getByLabel('Price Action 101', { exact: true }).check();
  await expect(page.getByText('Included courses (1)')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'plan-courses', info.project.name);
  await page.getByRole('button', { name: 'Save included courses' }).click();
  await expect(page.getByText('Included courses saved.')).toBeVisible();
  await page.goto('/admin/invitations?view=invitations');
  await page.getByRole('button', { name: 'Replace setup' }).click();
  await expect(page.getByRole('dialog', { name: 'Replace account setup' })).toBeVisible();
  await noOverflow(page);
  await expect(page.getByRole('textbox', { name: 'Sign-in email' })).toHaveCount(0);
  await shot(page, 'replace-setup', info.project.name);
  await page.getByRole('button', { name: 'Generate temporary password' }).click();
  await expect(page.getByRole('dialog', { name: 'Account setup ready' })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.goto('/admin/audit');
  await page.getByLabel('Action', { exact: true }).fill('update');
  const filtered = page.waitForResponse((response) => response.url().includes('/audit_logs?') && new URL(response.url()).searchParams.get('action') === 'eq.update');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await filtered;
  await expect(page).toHaveURL(/action=update/);
  await expect(page.getByRole('list', { name: 'Audit entries' })).toBeVisible();
  await expect(page.getByText('Entries 1–1')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'audit', info.project.name);
  expect(errors).toEqual([]);
});

test('an owner can reset a pending temporary password from its invitation row', async ({ page }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, staff);
  const pending = { id: 'pending-setup', email: 'pending@example.test', note: '', expires_at: '2099-01-01T00:00:00Z', created_at: now, used_at: null, revoked_at: null, role: null, requires_password_setup: true };
  const activated = { ...pending, id: 'activated-setup', email: 'activated@example.test', used_at: now };
  const signup = { ...pending, id: 'signup-link', email: 'signup@example.test', code: 'FIXTUREINVITE', requires_password_setup: false };
  let resets = 0;
  await page.route('**/rest/v1/invitations?**', (route) => route.fulfill({ json: [
    resets ? { ...pending, note: 'Setup replaced', revoked_at: now } : pending,
    activated, signup,
  ] }));
  await page.route('**/rest/v1/rpc/admin_replace_account_setup', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_setup_id: pending.id });
    resets++;
    return route.fulfill({ json: { setup_id: 'replacement-fixture', temporary_password: 'synthetic-fixture-password', email: pending.email, role: 'member', display_name: 'Fixture recipient', expires_at: pending.expires_at } });
  });

  await page.goto('/admin/invitations?view=invitations');
  const table = page.getByRole('table', { name: 'Invitations' });
  const row = table.getByRole('row').filter({ hasText: pending.email });
  await expect(row.getByText('Awaiting activation')).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `output/reset-pending-password/invitations-${info.project.name}.png` });
  const reset = row.getByRole('button', { name: `Reset password for ${pending.email}` });
  await expect(reset).toBeVisible({ timeout: 3000 });
  await expect(reset).toBeInViewport();
  await expect(row.getByRole('button', { name: 'Revoke' })).toBeVisible();
  await expect(table.getByRole('row').filter({ hasText: activated.email }).getByRole('button', { name: /Reset password/ })).toHaveCount(0);
  await expect(table.getByRole('row').filter({ hasText: signup.email }).getByRole('button', { name: /Copy invitation link/ })).toBeVisible();
  await expect(table.getByRole('row').filter({ hasText: signup.email }).getByRole('button', { name: /Reset password/ })).toHaveCount(0);
  await reset.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Replace account setup' });
  await expect(dialog.getByText(pending.email)).toBeVisible();
  await expect(dialog.getByText(/previous link and temporary password will stop working/i)).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `output/reset-pending-password/confirm-${info.project.name}.png` });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(resets).toBe(0);
  await reset.click();
  await dialog.getByRole('button', { name: 'Generate temporary password' }).click();
  const ready = page.getByRole('dialog', { name: 'Account setup ready' });
  await expect(ready.getByText(pending.email)).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Copy setup details' })).toBeVisible();
  await ready.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(row.getByText('Replaced')).toBeVisible();
  await expect(table.getByRole('row').filter({ hasText: activated.email }).getByText('Activated', { exact: true })).toBeVisible();
  expect(resets).toBe(1);
  expect(errors).toEqual([]);
});

test('members see rejected proofs, change password without re-entering email, and control notifications', async ({ page }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, member);
  await page.route('**/rest/v1/orders?**', (route) => route.fulfill({ json: [{
    id: orderId, status: 'pending', provider: 'manual', discount_minor: 0, total_minor: 49900, created_at: now,
    order_items: [{ title_snapshot: 'Monthly membership' }], payment_submissions: [{ status: 'rejected', created_at: now }],
  }] }));
  await page.route('**/rest/v1/notification_preferences?**', (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ payments: true, membership: false, replies: false });
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: { payments: false, membership: false, replies: false } });
  });
  await page.route('**/rest/v1/notifications?**', (route) => route.fulfill({ json: [
    { id: 'fixture-notification', read_at: now, created_at: now, type: 'payment_rejected', payload: { order_id: orderId } },
  ] }));
  await page.goto('/dashboard');
  const payment = page.getByRole('link', { name: 'Review and resubmit' });
  await expect(payment).toHaveAttribute('href', `/checkout/${orderId}`);
  await payment.scrollIntoViewIfNeeded();
  await noOverflow(page);
  await shot(page, 'dashboard', info.project.name);
  await page.goto('/account');
  await expect(page.getByText('DN-B5300000')).toBeVisible();
  await page.getByRole('button', { name: 'Manage', exact: true }).click();
  await page.getByLabel('Payment decisions').check();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByRole('link', { name: 'Payment needs new proof' })).toHaveAttribute('href', `/checkout/${orderId}`);
  await noOverflow(page);
  await shot(page, 'account', info.project.name);
  // Password change: the current password is checked by Supabase Auth before the new one is saved.
  await page.route(/\/auth\/v1\/token\?grant_type=password$/, (route) => (route.request().postDataJSON() as { password: string }).password === 'current-pass-1'
    ? route.fulfill({ json: fixtureSession(member) })
    : route.fulfill({ status: 400, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } }));
  let passwordUpdates = 0;
  await page.route('**/auth/v1/user', (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    passwordUpdates += 1;
    return route.fulfill({ json: fixtureSession(member).user });
  });
  // The fields stay hidden until the member asks to change the password.
  await expect(page.getByLabel(/^Current password/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Change password' }).click();
  const passwordForm = page.getByRole('dialog', { name: 'Change password' });
  await passwordForm.getByRole('button', { name: 'Update password' }).click();
  await expect(passwordForm.getByText('Enter your current password.')).toBeVisible();
  await passwordForm.getByLabel(/^Current password/).fill('wrong-pass-00');
  await passwordForm.getByLabel(/^New password/).fill('brand-new-pass-1');
  await passwordForm.getByLabel(/^Confirm new password/).fill('brand-new-pass-2');
  await passwordForm.getByRole('button', { name: 'Update password' }).click();
  await expect(passwordForm.getByText('The passwords do not match.')).toBeVisible();
  await passwordForm.getByLabel(/^Confirm new password/).fill('brand-new-pass-1');
  await passwordForm.getByRole('button', { name: 'Update password' }).click();
  await expect(passwordForm.getByText('Your current password is incorrect.')).toBeVisible();
  expect(passwordUpdates).toBe(0);
  await passwordForm.getByLabel(/^Current password/).fill('current-pass-1');
  await passwordForm.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('Password updated')).toBeVisible();
  expect(passwordUpdates).toBe(1);
  await expect(passwordForm).toHaveCount(0);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(passwordForm.getByLabel(/^Current password/)).toHaveValue('');
  await passwordForm.getByRole('link', { name: 'Email me a reset link' }).click();
  await expect(page.getByText('Send a password reset link to', { exact: false })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Email/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('members can retry a knowledge check and keep video filters in the URL', async ({ page }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, member);
  await page.route('**/rest/v1/lesson_practice?**', (route) => route.fulfill({ json: {
    question: 'Which field gives the first traded price?', option_a: 'Open', option_b: 'Close', option_c: 'Volume',
    correct_option: 'option_a', explanation: 'The open records the first traded price in the candle.',
  } }));
  await page.goto('/courses/price-action-101/lessons/l1');
  await expect(page.getByText('1 of 3 lessons complete')).toBeVisible();
  await expect(page.getByRole('img', { name: '33% of the course complete' })).toBeVisible();
  await page.getByRole('radio', { name: 'Close', exact: true }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Try another answer')).toBeVisible();
  await page.getByRole('radio', { name: 'Open', exact: true }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('The open records the first traded price in the candle.')).toBeVisible();
  await noOverflow(page);
  await shot(page, 'lesson-practice', info.project.name);
  // The journal filter checks were removed with the journal (owner, 2026-12-19).
  await page.goto('/videos?filter=saved&q=risk');
  const search = page.getByRole('searchbox', { name: 'Search videos' });
  await expect(search).toHaveValue('risk');
  const show = page.getByRole('combobox', { name: 'Show videos' });
  await expect(show).toHaveValue('saved');
  await show.selectOption('all');
  await expect(search).toHaveValue('risk');
  await expect(page).toHaveURL(/\/videos\?q=risk$/);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page).toHaveURL(/\/videos$/);
  await noOverflow(page);
  await shot(page, 'video-search', info.project.name);
  expect(errors).toEqual([]);
});

test('member search marks accounts that have not entered an invitation code', async ({ page }) => {
  await mockSupabase(page, staff);
  await page.route('https://fixture.supabase.test/rest/v1/rpc/admin_find_user', (route) => route.fulfill({ json: [
    { id: 'u-wait', email: 'waiting@example.test', display_name: 'Member 1a2b3c4d', status: 'active', invited: false },
    { id: 'u-in', email: 'joined@example.test', display_name: 'Joined', status: 'active', invited: true },
  ] }));
  // The shared fixture's entitlement row has no starts_at (the database always sets one); this member has no access yet.
  await page.route(/\/rest\/v1\/(entitlements|memberships)\?.*user_id=eq\.u-wait/, (route) => route.fulfill({ json: [] }));
  await page.goto('/admin/members');
  const field = page.getByRole('textbox', { name: /^Email or name/ });
  await field.fill('example');
  await field.press('Enter');
  const results = page.getByRole('listitem');
  await expect(results.filter({ hasText: 'waiting@example.test' }).getByText('Waiting for invitation code')).toBeVisible();
  await expect(results.filter({ hasText: 'joined@example.test' }).getByText('Waiting for invitation code')).toHaveCount(0);
  await results.filter({ hasText: 'waiting@example.test' }).getByRole('button').click();
  await expect(page.getByText('This account has not entered an invitation code')).toBeVisible();
  await page.screenshot({ path: `output/staff/member-waiting-${test.info().project.name}.png` });
});
