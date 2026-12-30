import { expect, test, type Page } from '@playwright/test';
import { mockGoogle, mockSupabase } from './fixtures';

const shot = (page: Page, name: string, project: string) => page.screenshot({ path: `output/google-sign-in/${project}-${name}.png`, animations: 'disabled' });
const google = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });

test('first sign-in: one button, then the dashboard, with nothing to fill in', async ({ page }, info) => {
  await mockSupabase(page);
  const seen = await mockGoogle(page);
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Get started' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(google(page)).toBeVisible();
  await expect(page.locator('main input')).toHaveCount(0);
  await shot(page, '1-login', info.project.name);
  await google(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shot(page, '2-dashboard', info.project.name);

  expect(seen.authorize).toHaveLength(1);
  const sent = seen.authorize[0]!.searchParams;
  expect(sent.get('provider')).toBe('google');
  expect(sent.get('prompt')).toBe('select_account');
  expect(sent.get('code_challenge')).toBeTruthy();
  expect(sent.get('redirect_to')).toBe(`${new URL(page.url()).origin}/auth/callback`);
  expect(seen.exchanges).toBe(1);
});

test('returning member: back to the page they asked for, still signed in after a reload, then signs out', async ({ page }, info) => {
  await mockSupabase(page);
  await mockGoogle(page);
  await page.goto('/charts?setup=breakout');
  await expect(page).toHaveURL(/\/login\?next=/);
  await google(page).click();
  await expect(page).toHaveURL(/\/charts\?setup=breakout$/);
  await page.reload();
  await expect(page).toHaveURL(/\/charts\?setup=breakout$/);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard$/);

  if (info.project.name === 'mobile') await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sb-fixture-auth-token'))).toBeNull();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});

test('cancelling at Google explains itself and the same button tries again', async ({ page }, info) => {
  await mockSupabase(page);
  await mockGoogle(page, {}, 'error=access_denied&error_description=The+user+denied');
  await page.goto('/login');
  await google(page).click();
  await expect(page.getByText('Google sign-in was cancelled.', { exact: false })).toBeVisible();
  await expect(page.getByText('The user denied')).toHaveCount(0);
  await shot(page, '3-cancelled', info.project.name);
  await mockGoogle(page);
  await google(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a failed exchange and closed sign-up do not leave the visitor stuck', async ({ page }) => {
  await mockSupabase(page);
  await mockGoogle(page);
  await page.route(/\/auth\/v1\/token\?grant_type=pkce$/, (r) => r.fulfill({ status: 400, json: { code: 400, error_code: 'bad_code_verifier', msg: 'code challenge does not match' } }));
  await page.goto('/login');
  await google(page).click();
  await expect(page.getByText('Google sign-in did not finish. Try again.')).toBeVisible();
  await expect(google(page)).toBeEnabled();
  await page.goto('/auth/callback?error=access_denied&error_code=signup_disabled');
  await expect(page.getByText('New accounts are closed right now.', { exact: false })).toBeVisible();
});

test('old sign-up and password addresses lead to the one sign-in page', async ({ page }) => {
  await mockSupabase(page);
  for (const path of ['/signup', '/apply', '/confirm', '/forgot-password', '/reset-password', '/activate-account']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login$/);
    await expect(google(page), path).toBeVisible();
  }
});

test('an outside address is never opened after sign-in', async ({ page }) => {
  await mockSupabase(page);
  await mockGoogle(page);
  await page.goto('/login?next=https%3A%2F%2Fother.example.test%2Fx');
  await google(page).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
