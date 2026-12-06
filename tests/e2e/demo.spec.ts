import { expect, test } from '@playwright/test';

// Runs against the dev server started with no Supabase settings, so the in-browser demo backend is used.
const DEMO = `http://localhost:${process.env.PW_DEMO_PORT ?? 5174}`;

test.describe('demo mode (no backend configured)', () => {
  test('the member demo account signs in and sees sample courses, trades and community', async ({ page }) => {
    await page.goto(`${DEMO}/login`);
    await expect(page.getByText('Backend not connected')).toHaveCount(0);
    await expect(page.getByText('Try a demo account')).toHaveCount(0);
    await page.getByLabel('Email').fill('ana@demo.test');
    await page.locator('input[name="current-password"]').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hi, Ana' })).toBeVisible();
    await expect(page.locator('span[title^="Demo mode"]:visible')).toBeVisible();
    await expect(page.getByRole('link', { name: /Price Action 101/ })).toBeVisible();

    await page.goto(`${DEMO}/trades`);
    await expect(page.getByRole('list', { name: 'Journal entries' }).getByRole('link')).toHaveCount(3);

    // The member area never links to the admin portal.
    await expect(page.getByRole('link', { name: /Admin portal/ })).toHaveCount(0);

    // Community: mentor posts only, pinned first; members comment and reply.
    await page.goto(`${DEMO}/community`);
    await expect(page.getByLabel('New post')).toHaveCount(0);
    await expect(page.getByRole('article').first()).toHaveAccessibleName('How to use the community');
    await expect(page.getByText('Draft: risk checklist')).toHaveCount(0);
    const review = page.getByRole('article', { name: 'Weekly market structure review' });
    await review.getByRole('button', { name: 'Comments' }).click();
    await expect(review.getByText('From the last two 4H closes that held.', { exact: false })).toBeVisible();
    await review.getByLabel('Write a comment').fill('Testing the demo: does this comment appear?');
    await review.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(review.getByText('Testing the demo: does this comment appear?')).toBeVisible();
  });

  test('video library: categories, search, locked videos, saving; membership page shows status and payments', async ({ page }) => {
    await page.goto(`${DEMO}/login`);
    await page.getByLabel('Email').fill('ana@demo.test');
    await page.locator('input[name="current-password"]').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hi, Ana' })).toBeVisible();

    // In-app navigation only from here: a reload would reset the demo's in-memory data.
    await page.getByRole('link', { name: /^(Video Library|Videos)$/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Video Library' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Continue watching' })).toBeVisible();
    const videos = page.getByRole('list', { name: 'Videos' });
    await expect(videos.getByRole('listitem')).toHaveCount(6); // the draft is hidden
    await page.getByRole('button', { name: 'Strategies' }).click();
    await expect(videos.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('button', { name: 'All videos' }).click();
    await page.getByLabel('Search videos').fill('losing');
    await expect(videos.getByRole('listitem')).toHaveCount(1);
    await expect(videos.getByText('After a losing week')).toBeVisible();
    await page.getByLabel('Search videos').fill('');

    // Bought Price Action 101 but not Risk First: the Risk First buyers' video is locked.
    await videos.getByRole('link', { name: /Sizing drills/ }).click();
    await expect(page.getByText('This video is for Risk First students')).toBeVisible();
    await expect(page.getByRole('link', { name: 'View Risk First' })).toHaveAttribute('href', '/courses/risk-first');

    // Save a watchable video, then find it under Saved.
    const back = page.locator('main').getByRole('link', { name: 'Video Library' });
    const categories = page.getByRole('navigation', { name: 'Video categories' });
    await back.click();
    await videos.getByRole('link', { name: /Weekly market review/ }).click();
    await expect(page.getByRole('heading', { name: /Weekly market review/ })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');
    await back.click();
    await categories.getByRole('button', { name: 'Saved' }).click();
    await expect(videos.getByRole('listitem')).toHaveCount(2);

    await page.goto(`${DEMO}/membership`);
    await expect(page.getByRole('heading', { name: 'Membership', level: 1 })).toBeVisible();
    await expect(page.getByText('Ending soon')).toBeVisible();
    await expect(page.getByText('Days left')).toBeVisible();
    await expect(page.getByText('Verified', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'How to pay' })).toBeVisible();
  });

  test('typing the demo email and a wrong password is refused', async ({ page }) => {
    await page.goto(`${DEMO}/login`);
    await page.getByLabel('Email').fill('ana@demo.test');
    await page.locator('input[type=password]').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('That email and password do not match an account.')).toBeVisible();
  });

  test('members are refused at the separate admin sign-in page', async ({ page }) => {
    await page.goto(`${DEMO}/admin`);
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.getByLabel('Email').fill('ana@demo.test');
    await page.locator('input[name="current-password"]').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText(/does not have admin access/)).toBeVisible();
  });

  test('the owner demo account still has to pass two-step verification for the admin portal', async ({ page }) => {
    await page.goto(`${DEMO}/admin/login`);
    await page.getByLabel('Email').fill('owner@demo.test');
    await page.locator('input[name="current-password"]').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/mfa/);
    await page.getByLabel('6-digit code').fill('000000');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByText(/That code did not work/)).toBeVisible();
    await page.getByLabel('6-digit code').fill('123456');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Paid revenue, last 30 days')).toBeVisible();

    // Invitations: approving a request issues a link locked to the requester's email.
    await page.getByRole('link', { name: 'Invitations' }).first().click();
    await expect(page.getByRole('heading', { name: 'Invitations' })).toBeVisible();
    await expect(page.getByText('Bea Reyes')).toBeVisible();
    await page.getByRole('button', { name: 'Approve and issue invitation' }).first().click();
    await expect(page.getByText('Invitation ready')).toBeVisible();
    await expect(page.getByText(/\/signup\?invite=[A-F0-9]{12}/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Email it' })).toHaveAttribute('href', /^mailto:bea%40demo\.test/);

    // Community: the admin publishes and pins; the post leads the feed.
    await page.getByRole('link', { name: 'Community' }).first().click();
    await page.getByLabel('Title').fill('Risk recap');
    await page.getByRole('textbox', { name: /^Post/ }).fill('Size every position from the stop.');
    await page.getByRole('button', { name: 'Publish', exact: true }).last().click();
    await expect(page.getByText('Post published.', { exact: false })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Risk recap' })).toBeVisible();

    // Video Library admin: a draft without a file is allowed; publishing without one is not.
    await page.getByRole('link', { name: 'Video Library' }).first().click();
    await expect(page.getByRole('table', { name: 'Library videos' })).toBeVisible();
    await page.getByLabel('Title').fill('Opening range basics');
    await page.getByRole('button', { name: 'Save video' }).click();
    await expect(page.getByText('Add the video file before publishing, or save as a draft.')).toBeVisible();
    await page.getByLabel('Publish', { exact: true }).selectOption('draft');
    await page.getByRole('button', { name: 'Save video' }).click();
    await expect(page.getByText('Draft saved.', { exact: false })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Library videos' }).getByText('Opening range basics')).toBeVisible();
  });

  test('checkout follows the four steps: method, transfer details with copy buttons, proof with remarks, pending verification', async ({ page }) => {
    await page.goto(`${DEMO}/login`);
    await page.getByLabel('Email').fill('ana@demo.test');
    await page.locator('input[name="current-password"]').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hi, Ana' })).toBeVisible();
    await page.goto(`${DEMO}/courses/risk-first`);
    await page.getByRole('button', { name: 'Buy course' }).click();
    await expect(page.getByRole('heading', { name: 'Pay by Bank Transfer' })).toBeVisible();
    await expect(page.getByText('Within 1 business day').first()).toBeVisible();
    await page.getByText('GCash', { exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Copy mobile number' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy amount to pay' })).toBeVisible();
    await page.locator('input[name=reference]').fill('7012 999 000 111');
    await page.locator('#receipt').setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.from('89504E470D0A1A0A', 'hex') });
    await page.locator('textarea[name=remarks]').fill('Sent via InstaPay');
    await page.getByRole('button', { name: 'Submit proof of payment' }).click();
    await expect(page.getByText('Pending verification').first()).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toContainText('Verification');
  });

  test('admins edit a payment method with a live preview; past proofs keep the old details; changes are listed', async ({ page }) => {
    await page.goto(`${DEMO}/admin/login`);
    await page.getByLabel('Email').fill('owner@demo.test');
    await page.locator('input[name="current-password"]').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByLabel('6-digit code').fill('123456');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole('link', { name: 'Payments' }).first().click();
    await page.getByRole('button', { name: 'Edit GCash' }).click();
    await page.getByLabel(/^Mobile number/).fill('0917 555 1234');
    await expect(page.getByLabel('Checkout preview').getByText('0917 555 1234')).toBeVisible();
    await page.getByRole('button', { name: 'Save method' }).click();
    await expect(page.getByText('Payment method updated.', { exact: false })).toBeVisible();
    // Marco's proof was sent to the old number and still shows it.
    await expect(page.getByText('0917 000 0000').first()).toBeVisible();
    await page.getByLabel(/^Estimated approval time/).fill('Within 2 business days');
    await page.getByRole('button', { name: 'Save checkout settings' }).click();
    await expect(page.getByText('Checkout settings saved.', { exact: false })).toBeVisible();
    const history = page.getByRole('list').filter({ hasText: 'Within 1 business day → Within 2 business days' });
    await expect(history).toBeVisible();
    await expect(history.getByText('Number: 0917 000 0000 → 0917 555 1234')).toBeVisible();
  });
});
