import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures';

const staff = { signedIn: true, admin: true, aal: 'aal2' } as const;
const existing = {
  id: 'legacy-invitation', email: 'fixture-recipient@example.test', code: 'ABCDEF123456', note: 'Existing invitation link',
  used_at: null, revoked_at: null, created_at: '2020-01-01T00:00:00Z', expires_at: '2099-01-01T00:00:00Z', role: 'admin',
};

test.beforeEach(async ({ page }, { project }) => {
  if (project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('drienova-theme', 'light'));
});

test('the Invitations table remains usable before the account setup migration', async ({ page }, { project }) => {
  await mockSupabase(page, staff);
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  let migrated = false;
  let legacyReads = 0;
  await page.route('**/rest/v1/invitations?**', (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get('select')?.includes('requires_password_setup')) {
      if (migrated) return route.fulfill({ json: [] });
      return route.fulfill({ status: 400, json: { code: '42703', message: 'column invitations.requires_password_setup does not exist' } });
    }
    legacyReads++;
    return route.fulfill({ json: [existing] });
  });
  await page.goto('/admin/invitations?view=invitations');
  const table = page.getByRole('table', { name: 'Invitations' });
  await expect(table).toBeVisible();
  await expect(table.getByText(existing.email)).toBeVisible();
  await expect(table.getByText('Invitation link · Admin')).toBeVisible();
  await expect(table.getByRole('button', { name: 'Copy invitation link for fixture-recipient@example.test' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'Revoke' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New invite', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled();
  await expect(page.getByText('Account setup needs a database update', { exact: true })).toBeVisible();
  expect(legacyReads).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  await page.screenshot({ path: `output/invitations-recovery/after-${project.name}.png` });
  const expiringRead = page.waitForResponse((response) => response.url().includes('/invitations?') &&
    new URL(response.url()).searchParams.get('requires_password_setup') === 'eq.true');
  await page.getByRole('button', { name: 'Expiring setups' }).click();
  await expiringRead;
  await expect(page.getByText('Account setup needs a database update', { exact: true })).toBeVisible();
  await expect(page.getByText('No setups expiring in 24 hours', { exact: true })).toHaveCount(0);
  expect(legacyReads).toBe(1);
  migrated = true;
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('No setups expiring in 24 hours', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('permission errors stay visible and retry keeps the modern invitation workflow', async ({ page }, { project }) => {
  await mockSupabase(page, staff);
  let permitRead = false;
  await page.route('**/rest/v1/invitations?**', (route) => {
    expect(new URL(route.request().url()).searchParams.get('select')).toContain('requires_password_setup');
    return permitRead
      ? route.fulfill({ json: [{ ...existing, requires_password_setup: true }] })
      : route.fulfill({ status: 403, json: { code: '42501', message: 'permission denied' } });
  });
  await page.goto('/admin/invitations?view=invitations');
  await expect(page.getByText('Sign in again with your staff account to load invitations.')).toBeVisible();
  await expect(page.getByText('Account setup needs a database update', { exact: true })).toHaveCount(0);
  permitRead = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  const table = page.getByRole('table', { name: 'Invitations' });
  await expect(table.getByText('Awaiting activation')).toBeVisible();
  await expect(table.getByRole('button', { name: /Copy invitation link/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  await page.screenshot({ path: `output/invitations-recovery/modern-${project.name}.png` });
});

test('the oldest invitation schema can issue member invitation links', async ({ page }) => {
  await mockSupabase(page, staff);
  const { role: _role, ...memberInvite } = existing;
  await page.route('**/rest/v1/invitations?**', (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get('select')?.split(',').includes('role')) {
      return route.fulfill({ status: 400, json: { code: '42703', message: 'column invitations.role does not exist' } });
    }
    return route.fulfill({ json: [memberInvite] });
  });
  await page.route('**/rest/v1/rpc/admin_create_invitation', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_email: null, p_note: '', p_days: 14 });
    return route.fulfill({ json: memberInvite });
  });
  await page.goto('/admin/invitations?view=invitations');
  await expect(page.getByRole('table', { name: 'Invitations' }).getByText('Invitation link', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New invite', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Issue an invitation' });
  await expect(dialog.getByRole('combobox', { name: 'Role' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Issue invitation' }).click();
  await expect(page.getByText('Invitation ready', { exact: true })).toBeVisible();
});

test('an admin invitation never falls back to a member invitation', async ({ page }) => {
  await mockSupabase(page, staff);
  let creates = 0;
  await page.route('**/rest/v1/rpc/admin_create_invitation', (route) => {
    creates++;
    expect(route.request().postDataJSON()).toMatchObject({ p_role: 'admin' });
    return route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } });
  });
  await page.goto('/admin/invitations');
  await page.getByRole('button', { name: 'New invite', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Issue an invitation' });
  await dialog.getByLabel('Email', { exact: true }).fill('fixture-staff@example.test');
  await dialog.getByRole('combobox', { name: 'Role' }).selectOption('admin');
  await dialog.getByRole('button', { name: 'Issue invitation' }).click();
  await expect(dialog.getByText('Admin invitations need a database update. You can create a member invitation.')).toBeVisible();
  expect(creates).toBe(1);
});
