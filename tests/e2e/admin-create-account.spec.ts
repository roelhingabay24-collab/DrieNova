import { test, expect } from '@playwright/test';
import { mockSupabase } from './fixtures';

test('admin creates a member using a verified email and gets private first sign-in details', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  const email = 'member@example.test';
  const requests: unknown[] = [];
  await page.route('**/rest/v1/rpc/admin_prepare_account', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: {
      setup_id: 'email-member', display_name: 'Test Member', email, role: 'member',
      expires_at: '2099-01-01T00:00:00Z', temporary_password: 'fixture-only',
    } });
  });
  await page.goto('/admin/members');
  await page.getByRole('button', { name: 'Create account', exact: true }).click({ timeout: 8000 });
  const dialog = page.getByRole('dialog');
  const login = dialog.getByLabel(/^Email or username/);
  await login.fill('other@example.test');
  await dialog.getByLabel(/^Display name/).fill('Test Member');
  const verified = dialog.getByRole('checkbox');
  await verified.check();
  await login.fill(email);
  await expect(verified).not.toBeChecked();
  const submit = dialog.getByRole('button', { name: 'Generate temporary password' });
  await expect(submit).toBeDisabled();
  expect(requests).toHaveLength(0);
  await verified.check();
  await submit.click();
  await expect(dialog.getByText(email, { exact: true })).toBeVisible();
  await expect(dialog.getByText('fixture-only')).toBeVisible();
  expect(requests).toEqual([{ p_email: email, p_display_name: 'Test Member', p_email_verified: true, p_role: 'member' }]);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('fixture-only')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Find a member' })).toBeVisible();
});

test('existing addresses are never converted into a second username account', async ({ page }) => {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  let usernameCalls = 0;
  await page.route('**/rest/v1/rpc/admin_prepare_username_account', route => {
    usernameCalls++;
    return route.abort();
  });
  await page.route('**/rest/v1/rpc/admin_prepare_account', route =>
    route.fulfill({ status: 400, json: { code: 'P0001', message: 'account_exists' } }));
  await page.goto('/admin/invitations');
  await page.getByRole('button', { name: 'Create account', exact: true }).click({ timeout: 8000 });
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Email or username/).fill('existing@example.test');
  await dialog.getByLabel(/^Display name/).fill('Existing Member');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Generate temporary password' }).click();
  await expect(dialog.getByText(/account already exists/i)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy setup details' })).toHaveCount(0);
  expect(usernameCalls).toBe(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
