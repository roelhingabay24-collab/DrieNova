import { createHash } from 'node:crypto';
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

  expect(seen.asked).toHaveLength(1);
  const sent = seen.asked[0]!.searchParams;
  expect(sent.get('prompt')).toBe('select_account');
  expect(sent.get('scope')).toBe('openid email profile');
  expect(sent.get('state')).toMatch(/^[0-9a-f]{64}$/);
  // Google returns to this site, so its page names this site and not the Supabase project.
  expect(sent.get('redirect_uri')).toBe(`${new URL(page.url()).origin}/auth/callback`);
  expect(seen.exchanges).toHaveLength(1);
  expect(seen.exchanges[0]).toMatchObject({ provider: 'google', id_token: 'fixture-token' });
  expect(createHash('sha256').update(seen.exchanges[0]!.nonce).digest('hex')).toBe(sent.get('nonce'));
  expect(await page.evaluate(() => sessionStorage.getItem('drienova-google-sign-in'))).toBeNull();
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
  await page.route(/\/auth\/v1\/token\?grant_type=id_token$/, (r) => r.fulfill({ status: 400, json: { code: 400, error_code: 'validation_failed', msg: 'Bad ID token' } }));
  await page.goto('/login');
  await google(page).click();
  await expect(page.getByText('Google sign-in did not finish. Try again.')).toBeVisible();
  await expect(google(page)).toBeEnabled();
  await page.goto('/auth/callback?error=access_denied&error_code=signup_disabled');
  await expect(page.getByText('New accounts are closed right now.', { exact: false })).toBeVisible();
});

test('a token this tab did not ask for is refused and never reaches Supabase', async ({ page }) => {
  await mockSupabase(page);
  const seen = await mockGoogle(page, {}, 'id_token=someone-elses&state=wrong');
  await page.goto('/login');
  await google(page).click();
  await expect(page.getByText('Google sign-in did not finish. Try again.')).toBeVisible();
  await page.goto('/login');
  await page.goto('/auth/callback#id_token=someone-elses');
  await expect(page.getByText('Google sign-in did not finish. Try again.')).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/callback$/);
  expect(seen.exchanges).toHaveLength(0);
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
