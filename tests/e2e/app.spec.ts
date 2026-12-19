import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures';

const shot = (name: string, project: string) => `tests/e2e/screenshots/${project}-${name}.png`;
// Screenshots record the settled, static state. Reduced motion *is* that state (motion is opt-in),
// and it also shows scroll-revealed sections that a full-page capture never scrolls to.
const still = (page: import('@playwright/test').Page) => page.emulateMedia({ reducedMotion: 'reduce' });

test.describe('public', () => {
  test('landing leads with video tutorials: invitation CTA, tutorial panels, how it works, FAQ and risk note', async ({ page }, info) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/dark/); // the whole site defaults to dark
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Learn the setup');
    await expect(page.getByText(/Video tutorials/).first()).toBeVisible(); // positioning (owner, 2026-12-19)
    // The feature accordion covers tutorials only: no journal, no community (owner, 2026-12-19).
    await page.getByRole('button', { name: /Video library/ }).click();
    await expect(page.getByText('The member app, shown with sample data.').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /journal|Worked examples/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'From request to first lesson' })).toBeVisible();
    await expect(page.getByText('₱499', { exact: true })).toBeVisible(); // whole-peso display price
    // FAQ: native disclosure, closed until opened.
    const faq = page.locator('details').filter({ hasText: 'Is this financial advice or a signal service?' });
    await expect(faq.getByText(/DrieNova is education/)).toBeHidden();
    await faq.locator('summary').click();
    await expect(faq.getByText(/DrieNova is education/)).toBeVisible();
    // The primary call to action goes to the invitation request page.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Request invitation' })).toHaveAttribute('href', '/apply');
    await expect(page.getByText(/substantial risk of loss/).first()).toBeVisible();
    // The approved intro video is the hero media: visible on the first screen, never autoplays, downloads nothing
    // until played, has captions, and its files are served.
    const intro = page.getByLabel('DrieNova introduction video, 42 seconds, with captions');
    await expect(page.getByRole('button', { name: 'Play the 42-second introduction' })).toBeVisible();
    await expect(intro).toHaveAttribute('preload', 'none');
    await expect(intro).not.toHaveAttribute('autoplay');
    await expect(intro).toHaveAttribute('poster', '/media/drienova-intro-poster.jpg');
    await expect(intro.locator('track[kind=captions]')).toHaveAttribute('src', '/media/drienova-intro.en.vtt');
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.endsWith('.mp4')))).toBe(false);
    for (const [path, type] of [['/media/drienova-intro.mp4', 'video/mp4'], ['/media/drienova-intro.en.vtt', 'text/vtt'], ['/media/drienova-intro-poster.jpg', 'image/jpeg']]) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type'], path).toContain(type);
    }
    await still(page);
    await page.screenshot({ path: shot('landing', info.project.name), fullPage: true });
  });

  test('landing intro video is on the first screen, plays from the hero play button, then shows native controls', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    const intro = page.getByLabel('DrieNova introduction video, 42 seconds, with captions');
    // Visible on the first screen, before any scrolling, on desktop and mobile.
    await expect(intro).toBeInViewport({ ratio: 0.6 });
    await expect(intro).not.toHaveAttribute('controls');
    await page.getByRole('button', { name: 'Play the 42-second introduction' }).click();
    await expect(page.getByRole('button', { name: 'Play the 42-second introduction' })).toHaveCount(0);
    await expect(intro).toHaveAttribute('controls');
    await expect.poll(() => intro.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.5);
    expect(await intro.evaluate((v: HTMLVideoElement) => v.error)).toBeNull();
  });

  test('landing in light theme (saved choice)', async ({ page }, info) => {
    await mockSupabase(page);
    await page.addInitScript(() => localStorage.setItem('drienova-theme', 'light'));
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await still(page);
    await page.screenshot({ path: shot('landing-light', info.project.name) });
  });

  test('policies (not yet in force until the owner’s details are set) are linked from the footer; each policy, About, Contact and FAQ opens', async ({ page }, info) => {
    await mockSupabase(page);
    await page.goto('/');
    const legal = page.getByRole('navigation', { name: 'Legal' });
    for (const name of ['Terms', 'Membership and access', 'Payments', 'Refunds and cancellation', 'Tutorial access agreement', 'Privacy', 'Intellectual property', 'Risk disclosure', 'Educational disclaimer']) {
      await expect(legal.getByRole('link', { name, exact: true })).toBeVisible();
    }
    // Positioning (owner, 2026-12-19): tutorials only, no coaching wording and no community guidelines.
    for (const name of ['Mentorship agreement', 'Community guidelines']) {
      await expect(legal.getByRole('link', { name, exact: true })).toHaveCount(0);
    }
    const company = page.getByRole('contentinfo').getByRole('navigation', { name: 'DrieNova' });
    for (const name of ['About', 'FAQ', 'Contact and support']) await expect(company.getByRole('link', { name })).toBeVisible();

    await legal.getByRole('link', { name: 'Payments', exact: true }).click();
    await expect(page).toHaveURL(/\/legal\/payments$/);
    await expect(page.getByRole('heading', { name: 'Payment policy', level: 1 })).toBeVisible();
    await expect(page.getByText(/takes effect once the details of the person who runs DrieNova are published/)).toBeVisible();
    await expect(page.getByText(/official QR code shown on the checkout page/)).toBeVisible();

    await page.goto('/legal/refunds');
    await expect(page.getByRole('heading', { name: 'Refund and cancellation policy', level: 1 })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Duplicate or erroneous payments.' })).toBeVisible();
    await page.goto('/legal/refund-policy');
    await expect(page).toHaveURL(/\/legal\/refunds$/);

    await page.goto('/legal/membership');
    await expect(page.getByText(/the new period starts when the current one ends/)).toBeVisible();

    await page.goto('/legal/mentorship'); // old link
    await expect(page).toHaveURL(/\/legal\/access$/);
    await expect(page.getByRole('heading', { name: 'Tutorial access agreement', level: 1 })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Managing your money, account or portfolio' })).toBeVisible();
    await expect(page.getByText(/coach|mentor/i)).toHaveCount(0);
    await page.goto('/legal/community'); // old link
    await expect(page).toHaveURL(/\/legal\/terms$/);
    await still(page);
    await page.screenshot({ path: shot('legal-access', info.project.name), fullPage: true });

    await page.goto('/legal');
    await expect(page.getByRole('heading', { name: 'Policies', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /Intellectual property policy/ })).toBeVisible();

    await page.goto('/about');
    await expect(page.getByRole('heading', { name: 'About DrieNova', level: 1 })).toBeVisible();
    await page.goto('/contact');
    await expect(page.getByRole('heading', { name: 'Contact and support', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Who runs DrieNova' })).toBeVisible();
    await page.goto('/faq');
    const faq = page.locator('details').filter({ hasText: 'Does my membership renew automatically?' });
    await faq.locator('summary').click();
    await expect(faq.getByText(/Nothing renews or is deducted automatically/)).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('faq', info.project.name), fullPage: true });
  });

  test('course page locks paid lessons and opens previews', async ({ page }, info) => {
    await mockSupabase(page);
    await page.goto('/courses/price-action-101');
    await expect(page.getByRole('heading', { name: 'Price Action 101', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /Reading a candle/ })).toBeVisible();
    await expect(page.getByText('Market structure').locator('xpath=..')).toContainText('(locked)');
    await still(page);
    await page.screenshot({ path: shot('course', info.project.name), fullPage: true });
  });

  test('buying while signed out sends the visitor to sign in and back', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/courses/price-action-101');
    await page.getByRole('button', { name: 'Sign in to buy' }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcourses%2Fprice-action-101/);
  });

  test('visitors request an invitation: fields are validated, then the request is confirmed', async ({ page }, info) => {
    await mockSupabase(page);
    await page.goto('/apply');
    await expect(page.getByRole('heading', { name: 'Request an invitation', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Request invitation' }).click();
    await expect(page.getByText('Enter your name (2 to 80 characters).')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveAttribute('autocomplete', 'email');
    await page.getByLabel('Full name').fill('Juan Dela Cruz');
    await page.getByLabel('Email').fill('juan@example.test');
    await page.getByLabel('About you').fill('Two years on forex. I want structure.');
    await still(page);
    await page.screenshot({ path: shot('apply', info.project.name), fullPage: true });
    await page.getByRole('button', { name: 'Request invitation' }).click();
    await expect(page.getByText('Request received')).toBeVisible();
  });

  test('sign-up asks only for email and password; the invitation code comes after', async ({ page }, info) => {
    await mockSupabase(page);
    await page.goto('/signup');
    await expect(page.getByText('You enter your invitation code next.')).toBeVisible();
    await expect(page.getByLabel('Invitation code')).toHaveCount(0);
    await expect(page.getByLabel(/Display name/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Confirm you have read the risk disclosure to continue.')).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('signup-errors', info.project.name) });
  });

  test('an invitation link sends its code with sign-up, without showing a code field', async ({ page }) => {
    await mockSupabase(page);
    let metadata: Record<string, unknown> | undefined;
    await page.route('https://fixture.supabase.test/auth/v1/signup*', async (route) => {
      metadata = route.request().postDataJSON().data;
      await route.fulfill({ json: { id: 'new-user', email: 'new@example.test', aud: 'authenticated', role: '', app_metadata: {}, user_metadata: {}, created_at: '2026-12-19T00:00:00Z' } });
    });
    await page.goto('/signup?invite=a1b2-c3d4-e5f6');
    await expect(page.getByText('Your invitation is applied when you sign up.')).toBeVisible();
    await expect(page.getByLabel('Invitation code')).toHaveCount(0);
    await page.getByLabel('Email').fill('new@example.test');
    await page.locator('input[autocomplete="new-password"]').fill('a-long-password');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Confirmation sent')).toBeVisible();
    expect(metadata).toEqual({ invite_code: 'A1B2C3D4E5F6' }); // no name taken from the email
  });

  test('a signed-in account without an invitation finishes on the code step, then gets in', async ({ page }, info) => {
    await mockSupabase(page, { signedIn: true });
    let invitedAt: string | null = null;
    await page.route(/\/rest\/v1\/profiles\?.*invited_at/, (route) =>
      route.fulfill({ json: { display_name: 'Ana', invited_at: invitedAt } }));
    await page.route('https://fixture.supabase.test/rest/v1/rpc/check_invitation', (route) => route.fulfill({ json: true }));
    let redeemed: unknown;
    await page.route('https://fixture.supabase.test/rest/v1/rpc/redeem_invitation', (route) => {
      redeemed = route.request().postDataJSON();
      invitedAt = '2026-12-19T00:00:00Z';
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto('/videos');
    await expect(page).toHaveURL(/\/invitation\?next=%2Fvideos/);
    const field = page.getByLabel(/^Invitation code/);
    await field.fill('a1b2 c3d4 e5f6');
    await expect(field).toHaveValue('A1B2-C3D4-E5F6');
    await expect(page.getByText('Code found.')).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('invitation-step', info.project.name) });
    await page.getByRole('button', { name: 'Join DrieNova' }).click();
    await expect(page).toHaveURL(/\/videos$/);
    expect(redeemed).toEqual({ p_code: 'A1B2C3D4E5F6' });
  });

  test('buying without an invitation goes to the code step, not to a "suspended" error', async ({ page }) => {
    await mockSupabase(page, { signedIn: true });
    await page.route(/\/rest\/v1\/profiles\?.*invited_at/, (route) => route.fulfill({ json: { display_name: 'Member 00000000', invited_at: null } }));
    let checkoutCalls = 0;
    await page.route('https://fixture.supabase.test/rest/v1/rpc/start_bank_transfer', (route) => { checkoutCalls++; return route.fulfill({ status: 400, json: { message: 'account_inactive' } }); });
    await page.goto('/courses/price-action-101');
    await page.getByRole('button', { name: 'Buy course' }).click();
    await expect(page).toHaveURL(/\/invitation\?next=%2Fcourses%2Fprice-action-101/);
    await expect(page.getByText(/suspended/)).toHaveCount(0);
    expect(checkoutCalls).toBe(0);
  });

  test('the code step explains a code locked to another email', async ({ page }) => {
    await mockSupabase(page, { signedIn: true });
    await page.route(/\/rest\/v1\/profiles\?.*invited_at/, (route) => route.fulfill({ json: { display_name: 'Ana', invited_at: null } }));
    await page.route('https://fixture.supabase.test/rest/v1/rpc/check_invitation', (route) => route.fulfill({ json: true }));
    await page.route('https://fixture.supabase.test/rest/v1/rpc/redeem_invitation', (route) =>
      route.fulfill({ status: 400, json: { code: '23514', message: 'invitation_email_mismatch', details: null, hint: null } }));
    await page.goto('/invitation');
    await page.getByLabel(/^Invitation code/).fill('A1B2C3D4E5F6');
    await page.getByRole('button', { name: 'Join DrieNova' }).click();
    await expect(page.getByText(/sent to a different email address/)).toBeVisible();
    await expect(page).toHaveURL(/\/invitation/);
  });

  test('member routes require sign-in', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/charts');
    await expect(page).toHaveURL(/\/login\?next=%2Fcharts/);
  });
});

test.describe('member', () => {
  test('dashboard shows progress, membership expiry warning and recent posts', async ({ page }, info) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Hi, Ana' })).toBeVisible();
    await expect(page.getByText('1 of 2 lessons complete')).toBeVisible();
    await expect(page.getByText(/membership ends soon/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Latest journal entries' })).toHaveCount(0);
    await still(page);
    await page.screenshot({ path: shot('dashboard', info.project.name), fullPage: true });
  });

// Journal switched off (owner, 2026-12-19): its page is kept in code but unreachable. Re-enable with the route.
  test.skip('trading journal lists entries; selecting one shows its ticket and updates, kept in the URL', async ({ page }, info) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/trades');
    const list = page.getByRole('list', { name: 'Journal entries' });
    await expect(list.getByRole('link')).toHaveCount(2);
    // The newest post is selected by default.
    await expect(page.getByRole('heading', { name: 'BTCUSDT' })).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('trades', info.project.name), fullPage: true });

    await list.getByRole('link', { name: /EUR\/USD/ }).click();
    await expect(page).toHaveURL(/\?post=/);
    await expect(page.getByRole('heading', { name: 'EUR/USD' })).toBeVisible();
    await expect(page.getByText('Stopped out on the NY open.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'EUR/USD' })).toBeVisible();

    await list.getByRole('link', { name: /BTCUSDT/ }).click();

    await page.getByRole('button', { name: 'View chart' }).click();
    await expect(page.getByRole('dialog', { name: 'Trade chart' })).toContainText('Fixture mode');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Keyboard stepping (j/k) and 1-click status chips.
    await page.keyboard.press('j');
    await expect(page.getByRole('heading', { name: 'EUR/USD' })).toBeVisible();
    await page.keyboard.press('k');
    await expect(page.getByRole('heading', { name: 'BTCUSDT' })).toBeVisible();
    const statusGroup = page.getByRole('group', { name: 'Filter by status' });
    await statusGroup.getByRole('button', { name: /^Closed/ }).click();
    await expect(list.getByRole('link')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'EUR/USD' })).toBeVisible();

    // Save custom filter preset, reload to verify persistence, apply, and remove.
    await page.getByRole('button', { name: 'Save filter' }).click();
    await page.getByLabel('Preset name').fill('Closed setups');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const presetsBar = page.getByRole('region', { name: 'Saved filter presets' });
    await expect(presetsBar.getByRole('button', { name: 'Closed setups', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(list.getByRole('link')).toHaveCount(2);
    await page.reload();
    await expect(presetsBar.getByRole('button', { name: 'Closed setups', exact: true })).toBeVisible();
    await presetsBar.getByRole('button', { name: 'Closed setups', exact: true }).click();
    await expect(page).toHaveURL(/status=closed/);
    await expect(list.getByRole('link')).toHaveCount(1);
    await presetsBar.getByRole('button', { name: 'Remove preset Closed setups' }).click();
    await expect(presetsBar).toHaveCount(0);

    // Quick Last 7 days toggle sets and clears ?since= in PHT.
    const last7d = page.getByRole('button', { name: 'Last 7 days' });
    await last7d.click();
    await expect(page).toHaveURL(/since=\d{4}-\d{2}-\d{2}/);
    await expect(last7d).toHaveAttribute('aria-pressed', 'true');
    await last7d.click();
    await expect(last7d).toHaveAttribute('aria-pressed', 'false');

    // Toggle Journal Outcome Analytics review panel (#7).
    const statsBtn = page.getByRole('button', { name: 'Review stats' });
    await statsBtn.click();
    await expect(page.getByRole('region', { name: 'Journal educational review summary' })).toBeVisible();
    await expect(page.getByText('Avg planned R : R')).toBeVisible();
    await statsBtn.click();

    await statusGroup.getByRole('button', { name: /^All/ }).click();
    await expect(list.getByRole('link')).toHaveCount(2);
  });

  test('member learning hub shows study paths and lesson player saves timestamped notes', async ({ page }, info) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/learn');
    await expect(page.getByRole('heading', { name: 'Study paths' })).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('study-paths', info.project.name), fullPage: true });
    await page.getByRole('link', { name: /Continue track|Start track|Review track/ }).first().click();
    await page.getByRole('link', { name: 'Reading a candle' }).click();
    await expect(page.getByRole('heading', { name: 'Timestamped notes' })).toBeVisible();
    await page.getByLabel('Lesson note').fill('Wait for liquidity sweep before entry');
    await page.getByRole('button', { name: /^Add note at/ }).click();
    await expect(page.getByRole('list', { name: 'Saved timestamped notes' }).getByText('Wait for liquidity sweep before entry')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('list', { name: 'Saved timestamped notes' }).getByText('Wait for liquidity sweep before entry')).toBeVisible();
  });

  test('journal is switched off: no menu item, /trades goes home and its chart view moved to /charts', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/trades');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('link', { name: 'Journal' })).toHaveCount(0);
    await page.goto('/trades?view=charts');
    await expect(page).toHaveURL(/\/charts$/);
    await expect(page.getByRole('heading', { name: 'Chart library' })).toBeVisible();
  });

  test('community is switched off for members: no menu item, and /community goes home', async ({ page }) => {
    // Owner decision 2026-12-19. Posts and comments stay in the database; staff keep /admin/community.
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/community');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('link', { name: 'Community' })).toHaveCount(0);
  });

  test('account lists orders with snapshot totals', async ({ page }, info) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/account');
    const order = page.getByRole('list', { name: 'Your orders' }).getByRole('listitem').filter({ hasText: 'Price Action 101' });
    await expect(order.getByText('₱1,349.10', { exact: true })).toBeVisible();
    await expect(order.getByText('Discount ₱149.90', { exact: true })).toBeVisible();
    await expect(order.getByText('Paid', { exact: true })).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('account', info.project.name), fullPage: true });
  });
});

test.describe('admin', () => {
  test('admins without MFA are sent to two-step verification', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal1' });
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/mfa\?next=%2Fadmin/);
  });

  test('members without a staff role cannot open the portal', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, aal: 'aal2' });
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('MFA-verified owner sees overview, trades and promotions', async ({ page }, info) => {
    await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('₱3,347.10')).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('admin-overview', info.project.name), fullPage: true });

    await page.goto('/admin/trades');
    await expect(page.getByRole('heading', { name: 'Journal entries' })).toBeVisible();
    await page.getByRole('button', { name: 'New entry' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText(/ticker in capitals/)).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('admin-trades', info.project.name), fullPage: true });

    await page.goto('/admin/promotions');
    await expect(page.getByText('LAUNCH10 · all')).toBeVisible();
    await still(page);
    await page.screenshot({ path: shot('admin-promotions', info.project.name), fullPage: true });
  });
});
