import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures';

// The editorial landing page: market replay controls, the Wall of Love gate and the product screenshots.
test.describe('landing editorial', () => {
  test('market replay: plays when scrolled to, pauses, jumps by chapter, and never loops', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await mockSupabase(page);
    await page.goto('/');
    const chapters = page.getByRole('list', { name: 'Replay chapters' });
    await page.getByRole('img', { name: /Illustrative replay/ }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const pause = page.getByRole('button', { name: 'Pause replay' });
    await expect(pause).toBeVisible();
    // The first chapter (liquidity). On desktop each button's name also carries its explanation.
    await expect(chapters.getByRole('button').first()).toHaveAttribute('aria-current', 'step', { timeout: 8000 });
    await pause.click();
    await expect(page.getByRole('button', { name: 'Play replay' })).toBeVisible();

    await chapters.getByRole('button', { name: /Fair value gap/ }).click();
    await expect(chapters.getByRole('button', { name: /Fair value gap/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('img', { name: /Fair value gap/ })).toBeAttached();

    await chapters.getByRole('button', { name: /Target reached/ }).click();
    await expect(page.getByRole('button', { name: 'Play replay again' })).toBeVisible();
  });

  test('market replay opens finished with reduced motion, with every note shown', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Target reached/ })).toHaveAttribute('aria-current', 'step');
    const hidden = await page.locator('.replay-note').evaluateAll((els) => els.filter((el) => getComputedStyle(el).opacity !== '1').length);
    expect(hidden).toBe(0);
    await expect(page.getByText('Illustrative replay built for teaching. Not market data and not a recommendation.')).toBeVisible();
  });

  test('Wall of Love stays hidden while the content file is empty', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'From request to first lesson' })).toBeVisible();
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

  test('hero image and product screenshots load; product shots are labelled as sample data', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    // Owner decision 2026-12-19: only the building image is used; the window/person image is not.
    await expect(page.locator('img[src*="/media/photo/towers"]')).toHaveCount(1);
    await expect(page.locator('img[src*="window-desk"]')).toHaveCount(0);
    for (const path of ['/media/photo/towers-1600.webp', '/media/product/courses-1600.webp', '/media/product/videos-1600.webp', '/media/product/dashboard-1600.webp', '/media/product/charts-1600.webp']) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type'], path).toContain('image/webp');
    }
    await expect(page.getByText('The member app, shown with sample data.').first()).toBeAttached();
  });

  test('intro video offers no download affordance but keeps its controls', async ({ page }) => {
    await mockSupabase(page);
    await page.goto('/');
    const video = page.locator('video[aria-label^="DrieNova introduction"]');
    await page.getByRole('button', { name: 'Play the 42-second introduction' }).click();
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('controlslist', /nodownload/);
    await expect(video).not.toHaveAttribute('controlslist', /nofullscreen/);
    // The context menu ("Save video as…") is suppressed on the player itself.
    const prevented = await video.evaluate((el) => !el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    expect(prevented).toBe(true);
  });
});
