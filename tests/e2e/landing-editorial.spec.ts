import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures';

// The landing page: hero film, payout card, lesson chart, price list, Wall of Love gate and product screenshot.
test.describe('landing editorial', () => {
  test('payouts: the largest is the headline and its real card is shown in front', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    const section = page.getByRole('region', { name: 'Largest payout so far: $2,070' });
    const card = section.getByRole('img', { name: /Proof of Payout card: \$2,070, issued to @Driezyyy/ });
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    // The two behind it are decoration.
    await expect(section.locator('img')).toHaveCount(3);
    await expect(section.getByRole('img')).toHaveCount(1);
  });

  test('lesson chart is labelled as an illustration and is complete with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockSupabase(page);
    await page.goto('/');
    const section = page.getByRole('region', { name: /One idea/ });
    await expect(section.getByRole('img', { name: /Illustrative chart/ })).toBeVisible();
    await expect(section.getByText('Illustration, not market data.')).toBeVisible();
    // Every mark is inside the visible part of the chart, on phones too.
    const cut = await section.locator('.lesson-chart').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.querySelectorAll('span')].filter((s) => { const r = s.getBoundingClientRect(); return r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom; }).map((s) => s.textContent);
    });
    expect(cut).toEqual([]);
    expect(await section.locator('.lesson-chart').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });

  test('price list shows live plan and course prices, and each row opens its page', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    const section = page.getByRole('region', { name: /Pick a course/ });
    await expect(section.getByRole('link', { name: /Monthly membership.*₱499.*for 30 days/ })).toHaveAttribute('href', '/pricing');
    await expect(section.getByRole('link', { name: /Price Action 101.*₱1,499.*one payment/ })).toHaveAttribute('href', '/courses/price-action-101');
    await expect(section.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', '/login');
  });

  test('the page scrollbar is hidden on public pages, which still scroll', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // the page itself has arrived, not just the shell
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth)).toBe('none');
    await page.keyboard.press('End');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(500);
  });

  test('the member area keeps its scrollbar', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/dashboard');
    await expect(page.getByRole('main')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth)).toBe('auto');
  });

  test('price list says so when nothing is published yet', async ({ page }) => {
    await mockSupabase(page);
    await page.route(/\/rest\/v1\/(plans|courses)\b/, (r) => r.fulfill({ json: [] }));
    await page.goto('/');
    await expect(page.getByText('Courses and plans are announced soon.')).toBeVisible();
  });

  test('Wall of Love stays hidden while the content file is empty', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Before\s*you join/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'In their words.' })).toHaveCount(0);
  });

  test('Wall of Love shows only consented, verified entries', async ({ page }) => {
    await mockSupabase(page);
    // SYNTHETIC entries, served only to this test.
    const entry = { id: 'x', quote: 'Synthetic quote for the test.', name: 'Test Member', source: 'Community', date: '2026-12-01', consent: true, verified: true };
    await page.route('**/content/wall.json', (r) => r.fulfill({ json: { entries: [entry, { ...entry, id: 'y', quote: 'Not consented.', consent: false }] } }));
    await page.goto('/');
    const wall = page.getByRole('region', { name: 'In their words.' });
    await expect(wall.getByText('Synthetic quote for the test.')).toBeVisible();
    await expect(wall.getByText('Not consented.')).toHaveCount(0);
    await expect(wall.getByText(/not a promise of results/)).toBeVisible();
  });

  test('hero film: plays muted and looped behind still text, uses the right file, shows no controls, and rests off screen', async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await mockSupabase(page);
    await page.goto('/');
    const film = page.locator('video.hero-film');
    await expect(film).toHaveAttribute('data-shown', 'true', { timeout: 15_000 });
    const state = () => film.evaluate((v: HTMLVideoElement) => ({ paused: v.paused, muted: v.muted, loop: v.loop, controls: v.controls, src: v.currentSrc, w: v.getBoundingClientRect().width, vw: document.documentElement.clientWidth }));
    const s = await state();
    expect(s).toMatchObject({ paused: false, muted: true, loop: true, controls: false });
    expect(s.src).toContain(info.project.name === 'mobile' ? 'hero-720.mp4' : 'hero-1600.mp4');
    expect(s.w).toBe(s.vw);
    // Only one of the two files is downloaded.
    expect(await page.evaluate(() => new Set(performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\/film\/hero-\d+\.mp4/.test(n))).size)).toBe(1);
    // No pause button (owner, 2026-12-22). Reduced motion gets the poster instead: see the next test.
    await expect(page.getByRole('button', { name: /background film/ })).toHaveCount(0);
    await page.locator('#faq').evaluate((el) => el.scrollIntoView());
    await expect.poll(async () => (await state()).paused).toBe(true);
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(async () => (await state()).paused).toBe(false);
  });

  test('hero film is not downloaded with reduced motion: the poster stands in', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockSupabase(page);
    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('img[src*="hero-poster"]')).toBeVisible();
    await expect(page.locator('video.hero-film')).toHaveCount(0);
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.includes('/film/hero-') && r.name.endsWith('.mp4')))).toBe(false);
  });

  test('hero images and the product screenshot load; the product shot is labelled as sample data', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    // The film's poster is the hero image (owner, 2026-12-22); the window/person image is never used.
    await expect(page.locator('img[src*="/media/film/hero-poster"]')).toHaveCount(1);
    await expect(page.locator('img[src*="window-desk"]')).toHaveCount(0);
    for (const path of ['/media/film/hero-poster-1600.webp', '/media/film/hero-poster-720.webp', '/media/photo/towers-1600.webp', '/media/product/videos-1600.webp']) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type'], path).toContain('image/webp');
    }
    await expect(page.getByText('The member app, shown with sample data.').first()).toBeAttached();
  });
});
