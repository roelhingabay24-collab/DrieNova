import { expect, test } from '@playwright/test';
import type { Plan } from '@drienova/shared';
import { fixtureSession, mockSupabase } from './fixtures';

const seededStaff = { signedIn: true, admin: true, aal: 'aal2' } as const;
const shot = (name: string, project: string) => `output/admin-navigation/after-${name}-${project}.png`;

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('shared sign-in retains legacy admin bookmarks and complete deep links', async ({ page }, info) => {
  const staff = { admin: true, adminMfaRequired: false };
  await mockSupabase(page, staff);
  await page.route(/\/auth\/v1\/token\?grant_type=password$/, (route) => route.fulfill({ json: fixtureSession(staff) }));
  const deepLink = '/admin/audit?view=recent#main';
  const encoded = encodeURIComponent(deepLink);
  await page.goto(`/admin/login?next=${encoded}`);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encoded}$`));
  await expect(page.getByRole('heading', { name: 'Sign in to DrieNova' })).toBeVisible();
  await page.screenshot({ path: shot('login', info.project.name) });
  await page.getByLabel(/^Email/).fill('ana@example.test');
  await page.getByLabel(/^Password/).fill('playwright-fixture-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/audit\?view=recent#main$/);
  await page.goto('/login?next=%2Fextra%2F..%2F%2Fother.example.test');
  await expect(page).toHaveURL(/\/admin$/);
});

test('staff stay strictly in the admin portal without a POV switcher and open audit details', async ({ page }, info) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, seededStaff);
  await page.goto('/admin/audit');
  await expect(page.getByRole('list', { name: 'Audit entries' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Newer' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Older' })).toBeDisabled();
  await page.locator('summary').filter({ hasText: 'Courses' }).click();
  await expect(page.getByText(/₱1,299\.00.*₱1,499\.00/)).toBeVisible();
  const menu = page.getByRole('button', { name: 'Account menu: Ana' });
  await menu.click();
  const badge = page.getByText('Owner', { exact: true }).filter({ visible: true });
  const badgeBounds = (await badge.boundingBox())!;
  expect(badgeBounds.x + badgeBounds.width).toBeLessThanOrEqual((await menu.boundingBox())!.x);
  await expect(page.getByRole('link', { name: 'Open member app' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open Admin console' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Account settings' })).toHaveAttribute('href', '/admin/account');
  await page.screenshot({ path: shot('admin', info.project.name) });
  if (info.project.name === 'desktop') {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Account settings' })).toHaveCount(0);
    await expect(menu).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await page.getByRole('link', { name: 'Account settings' }).click();
  await expect(page).toHaveURL(/\/admin\/account$/);
  await expect(page.getByRole('heading', { name: 'Account settings' })).toBeVisible();
  // Staff cannot return to the public landing page or enter the learner workspace.
  await page.goto('/');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/trades');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/courses');
  await expect(page).toHaveURL(/\/admin\/courses$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test('signed-in learners cannot return to landing, have no admin switch, and stay in-app on courses', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true, member: true });
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/apply');
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/pricing');
  await expect(page).toHaveURL(/\/membership$/);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Account menu: Ana' }).click();
  await expect(page.getByRole('link', { name: 'Account settings' })).toHaveAttribute('href', '/account');
  await expect(page.getByRole('link', { name: 'Open Admin console' })).toHaveCount(0);
  await page.screenshot({ path: shot('member', info.project.name) });
  await page.goto('/admin/plans');
  await expect(page).toHaveURL(/\/dashboard$/);
  // Coursera-style unified learner shell: courses stay inside MemberLayout without marketing footer.
  await page.goto('/courses/price-action-101');
  await expect(page.getByRole('heading', { name: 'Price Action 101' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: info.project.name === 'mobile' ? 'Member (mobile)' : 'Member' })).toBeVisible();
});

test('staff can create a hidden plan from the empty state and edit the result', async ({ page }, info) => {
  await mockSupabase(page, seededStaff);
  const plans: Plan[] = [];
  let attempts = 0;
  await page.route(/\/rest\/v1\/plans(?:\?|$)/, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: new URL(request.url()).searchParams.has('id') ? plans[0] : plans });
    const values = request.postDataJSON() as Omit<Plan, 'id'>;
    if (request.method() === 'POST') {
      attempts++;
      if (attempts === 1) return route.fulfill({ status: 409, json: { code: '23505', message: 'duplicate key' } });
      plans.push({ ...values, id: '00000000-0000-4000-8000-000000000010' });
    } else {
      Object.assign(plans[0]!, values);
    }
    return route.fulfill({ json: { id: plans[0]!.id } });
  });
  await page.goto('/admin/plans');
  await expect(page.getByText('No membership plans yet')).toBeVisible();
  await page.screenshot({ path: shot('plans-empty', info.project.name) });
  const create = page.getByRole('button', { name: 'Create plan' });
  const dialog = page.getByRole('dialog', { name: 'New membership plan' });
  await create.click();
  await expect(page.getByRole('heading', { name: 'New membership plan' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('No membership plans yet')).toBeVisible();
  await create.click();
  await page.getByLabel(/^Plan name/).fill('Founders Club');
  await page.getByLabel(/^Price \(PHP\)/).fill('499.75');
  await expect(page.getByLabel(/^Plan identifier/)).toHaveValue('founders-club');
  await expect(page.getByRole('checkbox', { name: /^On sale/ })).not.toBeChecked();
  await page.screenshot({ path: shot('plans-form', info.project.name) });
  await dialog.getByRole('button', { name: 'Create plan' }).click();
  await expect(page.getByText(/identifier is already in use/)).toBeVisible();
  await page.getByLabel(/^Plan identifier/).fill('founders-club-2026');
  await dialog.getByRole('button', { name: 'Create plan' }).click();
  await expect(page.getByText('Membership plan created.')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Membership plans' }).getByText('Founders Club')).toBeVisible();
  expect(plans[0]).toMatchObject({ name: 'Founders Club', slug: 'founders-club-2026', price_minor: 49975, enabled: false });
  await expect(create).toBeVisible();
  await page.getByRole('button', { name: 'Edit Founders Club' }).click();
  await page.getByRole('checkbox', { name: 'On sale' }).check();
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Plan saved. New prices apply to new orders only.')).toBeVisible();
  expect(plans[0]!.enabled).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('video rows are paginated and editor details and course options load on demand', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('drienova-theme', 'light'));
  await mockSupabase(page, seededStaff);
  const courseRequests: string[] = [];
  page.on('request', (request) => { if (new URL(request.url()).pathname === '/rest/v1/courses') courseRequests.push(request.url()); });
  const rows = Array.from({ length: 22 }, (_, index) => ({
    id: `video-${index + 1}`, title: `Video ${(index + 1).toString().padStart(2, '0')}`,
    category: 'tutorial', access: 'membership', duration_seconds: 125, publish_at: null, expires_at: null, courses: null,
  }));
  const requests: URLSearchParams[] = [];
  let writes = 0;
  await page.route(/\/rest\/v1\/videos(?:\?|$)/, async (route) => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    if (request.method() === 'POST') {
      writes++;
      expect(request.postDataJSON()).toMatchObject({ title: 'A draft video', publish_at: null, object_path: null });
      return route.fulfill({ json: { id: 'new-video' } });
    }
    requests.push(params);
    const id = params.get('id')?.slice(3);
    if (id) return route.fulfill({ json: { ...rows.find((row) => row.id === id), description: 'Private editor description', course_id: null, object_path: null, thumbnail_path: null } });
    const offset = Number(params.get('offset') ?? 0);
    return route.fulfill({ json: rows.slice(offset, offset + Number(params.get('limit'))) });
  });
  await page.goto('/admin/videos');
  const table = page.getByRole('table', { name: 'Library videos' });
  await expect(table.getByRole('row')).toHaveCount(21);
  expect(requests[0]?.get('limit')).toBe('21');
  expect(requests[0]?.get('select')).not.toContain('object_path');
  await expect(page.getByLabel(/^Video file/)).toHaveCount(0);
  expect(courseRequests).toHaveLength(0);
  await page.screenshot({ path: shot('videos-list', info.project.name), scale: 'css' });
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(page.getByText('Page 2')).toBeVisible();
  await page.getByRole('button', { name: 'Edit Video 21' }).click();
  await expect(page.getByLabel(/^Description/)).toHaveValue('Private editor description');
  expect(requests.at(-1)?.get('id')).toBe('eq.video-21');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add video' }).click();
  await page.getByLabel(/^Title/).fill('A draft video');
  await page.getByLabel('Who can watch').selectOption('course_buyers');
  await expect(page.getByRole('option', { name: 'Price Action 101' })).toHaveCount(1);
  expect(courseRequests).toHaveLength(1);
  await page.getByLabel('Who can watch').selectOption('membership');
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(page.getByText(/Add the video file before publishing/)).toBeVisible();
  await page.getByLabel('Publish', { exact: true }).selectOption('draft');
  await page.screenshot({ path: shot('video-dialog', info.project.name), scale: 'css' });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText(/Draft saved/)).toBeVisible();
  expect(writes).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('catalog, journal, community, promotions, and invitations keep forms in dialogs', async ({ page }, info) => {
  await mockSupabase(page, seededStaff);
  for (const [route, action, title] of [
    ['courses', 'New course', 'New course'], ['trades', 'New entry', 'New entry'], ['community', 'New post', 'New post'],
    ['promotions', 'New promotion', 'New promotion'], ['invitations', 'New invite', 'Issue an invitation'],
  ]) {
    await page.goto(`/admin/${route}`);
    const trigger = page.getByRole('button', { name: action, exact: true });
    await trigger.click();
    await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    await page.screenshot({ path: shot(`${route}-dialog`, info.project.name), scale: 'css' });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test('owner prepares a one-time credential and the recipient sets a different password', async ({ page, context }, info) => {
  const temporary = 'Aa1!0123456789abcdef0123456789abcdef';
  const setupId = '52d6875f-10af-4f56-af12-3b10aeb181ed';
  const email = 'new.operator@example.test';
  await mockSupabase(page, seededStaff);
  await page.route('**/rest/v1/rpc/admin_prepare_account', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_email: email, p_display_name: 'new operator', p_email_verified: true, p_role: 'admin' });
    return route.fulfill({ json: { setup_id: setupId, email, display_name: 'New Operator', role: 'admin', expires_at: '2027-01-01T00:00:00Z', temporary_password: temporary } });
  });
  await page.goto('/admin/invitations');
  await page.getByRole('button', { name: 'Set up account' }).click();
  await page.getByLabel(/^Sign-in email/).fill(email);
  await expect(page.getByLabel(/^Display name/)).toHaveValue('new operator');
  await page.getByLabel('Role').selectOption('admin');
  await page.getByRole('checkbox', { name: /verified that this email/ }).check();
  await page.screenshot({ path: shot('account-setup', info.project.name), scale: 'css' });
  await page.getByRole('button', { name: 'Generate temporary password' }).click();
  await expect(page.getByText(temporary, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText(temporary, { exact: true })).toHaveCount(0);

  const recipient = await context.newPage();
  await recipient.emulateMedia({ reducedMotion: 'reduce' });
  if (info.project.name === 'mobile') await recipient.setViewportSize({ width: 390, height: 844 });
  // A separate storage state is required because the staff fixture seeded its session in the first tab.
  await recipient.addInitScript(() => localStorage.removeItem('sb-fixture-auth-token'));
  const newAdmin = { admin: true, adminMfaRequired: true };
  await mockSupabase(recipient, newAdmin);
  let calls = 0;
  let enrollments = 0;
  const recipientErrors: Error[] = [];
  recipient.on('pageerror', (error) => recipientErrors.push(error));
  recipient.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/auth/v1/factors') enrollments++;
  });
  await recipient.route('**/functions/v1/activate-account', (route) => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({ setup_id: setupId, current_password: temporary, new_password: 'a-new-fixture-password', confirm_password: 'a-new-fixture-password' });
    return route.fulfill({ json: { email } });
  });
  await recipient.route(/\/auth\/v1\/token\?grant_type=password$/, (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ email, password: 'a-new-fixture-password' });
    return route.fulfill({ json: fixtureSession(newAdmin) });
  });
  await recipient.goto('/activate-account');
  await expect(recipient.getByText('Open the full setup link from your administrator.')).toBeVisible();
  expect(calls).toBe(0);
  await recipient.goto(`/activate-account?setup=${setupId}`);
  await expect(recipient.getByRole('heading', { name: 'Activate your account' })).toBeVisible();
  await expect(recipient.getByLabel(/^Email/)).toHaveCount(0);
  await recipient.screenshot({ path: shot('activate-account', info.project.name), scale: 'css' });
  await recipient.getByLabel(/^Current temporary password/).fill(temporary);
  await recipient.getByLabel(/^New password/).fill('a-new-fixture-password');
  await recipient.getByLabel(/^Confirm new password/).fill('a-mismatched-password');
  await recipient.getByRole('button', { name: 'Set password' }).click();
  await expect(recipient.getByText('The new passwords do not match.')).toBeVisible();
  expect(calls).toBe(0);
  await recipient.getByLabel(/^Confirm new password/).fill('a-new-fixture-password');
  await recipient.getByRole('button', { name: 'Set password' }).click();
  await expect(recipient).toHaveURL(/\/mfa\?next=%2Fadmin$/);
  await expect(recipient.getByText('Scan with an authenticator app')).toBeVisible();
  expect(calls).toBe(1);
  expect(enrollments).toBe(1);
  expect(recipientErrors).toEqual([]);
});
