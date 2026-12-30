import { expect, test } from '@playwright/test';
import { fixtureSession, mockSupabase } from './fixtures';

const username = 'member-one';
const email = `${username}@accounts.drienova.invalid`;
const temporary = 'Aa1!0123456789abcdef0123456789abcdef';
const permanent = 'new-member-password';

test('sign-in distinguishes an unavailable setup service from rejected credentials', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockSupabase(page);
  let unavailable = false;
  let activeAccount = false;
  await page.route('**/functions/v1/activate-account', (route) => unavailable
    ? route.abort()
    : route.fulfill({ status: 400, json: { message: 'The temporary password is invalid or has expired.' } }));
  await page.route(/\/auth\/v1\/token\?grant_type=password$/, (route) => activeAccount
    ? route.fulfill({ json: fixtureSession({ member: true }) }) : route.fulfill({
    status: 400, json: { code: 'invalid_credentials', message: 'Invalid login credentials' },
  }));

  await page.goto('/login');
  await page.getByLabel(/^Email or username/).fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(temporary);
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await signIn.click();
  await expect(page.getByText('Those sign-in details do not match an account.')).toBeVisible();
  await page.screenshot({ path: `output/first-sign-in-diagnostics/rejected-${info.project.name}.png`, scale: 'css' });

  unavailable = true;
  await signIn.click();
  await expect(signIn).toBeEnabled();
  await page.screenshot({ path: `output/first-sign-in-diagnostics/unavailable-${info.project.name}.png`, scale: 'css' });
  await expect(page.getByText('Temporary password setup is unavailable. Try again or contact your administrator.')).toBeVisible({ timeout: 3000 });
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

  activeAccount = true;
  await signIn.click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('staff prepare a username and the recipient must change the temporary password at sign-in', async ({ page, browser }, info) => {
  const viewport = info.project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1366, height: 900 };
  const shot = (name: string) => info.outputPath(`${name}-${info.project.name}.png`);
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (value: string) => sessionStorage.setItem('fixture-copied-setup', value) },
  }));
  await page.route('**/rest/v1/rpc/admin_prepare_username_account', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_username: 'Member-One' });
    return route.fulfill({ json: { setup_id: 'fixture-user', email, display_name: username, role: 'member', expires_at: '2099-01-01T00:00:00Z', temporary_password: temporary } });
  });

  const recipient = await browser.newPage({ viewport, isMobile: info.project.name === 'mobile', hasTouch: info.project.name === 'mobile' });
  try {
    await recipient.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    recipient.on('pageerror', (error) => errors.push(error.message));
    await mockSupabase(recipient, { member: true });
    let checks = 0;
    let changes = 0;
    let signIns = 0;
    await recipient.route('**/functions/v1/activate-account', (route) => {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ login_email: email, current_password: temporary });
      if (body.check_only) {
        checks++;
        return route.fulfill({ json: { ready: true } });
      }
      expect(body).toMatchObject({ new_password: permanent, confirm_password: permanent });
      changes++;
      return route.fulfill({ json: { email } });
    });
    await recipient.route(/\/auth\/v1\/token\?grant_type=password$/, (route) => {
      signIns++;
      expect(changes).toBe(1);
      expect(route.request().postDataJSON()).toMatchObject({ email, password: permanent });
      const session = fixtureSession({ member: true });
      return route.fulfill({ json: { ...session, user: { ...session.user, email } } });
    });

    await recipient.goto('/login');
    await expect(recipient.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await recipient.screenshot({ path: shot('login'), scale: 'css' });
    await page.goto('/admin/invitations');
    await page.getByRole('button', { name: 'Create account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create member account' });
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: shot('setup'), scale: 'css', animations: 'disabled' });
    await expect(dialog.getByLabel(/^Email or username/)).toBeVisible({ timeout: 3000 });
    await dialog.getByLabel(/^Email or username/).fill('Member-One');
    await dialog.getByRole('button', { name: 'Generate temporary password' }).click();
    await expect(page.getByRole('dialog', { name: 'Account setup ready' }))
      .toHaveAccessibleDescription(/Share the username and temporary password/);
    await expect(page.getByText(temporary, { exact: true })).toBeVisible();
    await expect(page.getByText(email, { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Copy setup details' }).click();
    expect(await page.evaluate(() => sessionStorage.getItem('fixture-copied-setup')))
      .toBe(`Sign in to DrieNova at ${new URL(page.url()).origin}/login\nUsername: ${username}\nTemporary password: ${temporary}`);
    await page.getByRole('button', { name: 'Done' }).click();

    await recipient.getByLabel(/^Email or username/).fill('Member-One');
    await recipient.locator('input[autocomplete="current-password"]').fill(temporary);
    await recipient.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(recipient.getByRole('heading', { name: 'Choose your password' })).toBeVisible();
    await expect(recipient).toHaveURL(/\/login$/);
    expect({ checks, changes, signIns }).toEqual({ checks: 1, changes: 0, signIns: 0 });
    expect(await recipient.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await recipient.screenshot({ path: shot('choose-password'), scale: 'css' });

    await recipient.getByLabel(/^New password/).fill(temporary);
    await recipient.getByLabel(/^Confirm new password/).fill(temporary);
    await recipient.getByRole('button', { name: 'Set password' }).click();
    await expect(recipient.getByText(/different from the temporary one/i)).toBeVisible();
    expect(changes).toBe(0);
    await recipient.getByLabel(/^New password/).fill(permanent);
    await recipient.getByLabel(/^Confirm new password/).fill(permanent);
    await recipient.getByRole('checkbox', { name: /trading carries a risk/ }).check();
    await recipient.getByRole('button', { name: 'Set password' }).click();
    await expect(recipient).toHaveURL(/\/dashboard$/);
    expect({ changes, signIns }).toEqual({ changes: 1, signIns: 1 });
    await recipient.goto('/account');
    await expect(recipient.getByRole('listitem').filter({ hasText: 'Username' })).toContainText(username);
    await recipient.getByRole('button', { name: 'Change password' }).click();
    await expect(recipient.getByRole('dialog', { name: 'Change password' }).getByLabel(/^Current password/)).toBeVisible();
    // Username accounts have no inbox, so no emailed reset link is offered.
    await expect(recipient.getByRole('link', { name: 'Email me a reset link' })).toHaveCount(0);
    expect(await recipient.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await recipient.screenshot({ path: shot('member-account-password'), scale: 'css' });
    await recipient.getByRole('button', { name: 'Cancel' }).click();
    await expect(recipient.getByRole('dialog', { name: 'Change password' })).toHaveCount(0);
    await recipient.screenshot({ path: shot('member-account'), scale: 'css' });
    expect(errors).toEqual([]);
  } finally {
    await recipient.close();
  }
});
