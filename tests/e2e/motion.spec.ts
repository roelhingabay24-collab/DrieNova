import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// Motion is opt-in. These checks prove both halves: the motion actually runs for people who have
// not asked for less, and with reduced motion nothing animates and nothing is left hidden.

const running = (page: Page) =>
  page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName).filter(Boolean));

test.describe('motion', () => {
  // Journal switched off (owner, 2026-12-19): its page is kept in code but unreachable.
  test.skip('feed rows rise in staggered; the selected ticket prints in and its meter fills', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/trades');
    await expect(page.getByRole('heading', { name: 'BTCUSDT' })).toBeVisible();
    const names = await running(page);
    expect(names).toContain('dn-print');
    expect(names).toContain('dn-fill');
    // The second row starts later than the first.
    const delays = await page.getByRole('list', { name: 'Journal entries' }).locator('a.motion-rise').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationDelay));
    expect(delays.length).toBeGreaterThan(1);
    expect(delays[0]).not.toBe(delays[1]);
  });

  test('pages rise in after navigation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Welcome back, Ana.' })).toBeVisible();
    if (test.info().project.name === 'mobile') await page.getByRole('link', { name: 'Menu', exact: true }).filter({ visible: true }).click();
    await page.getByRole('link', { name: /^Chart(s| library)$/ }).filter({ visible: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Chart library' })).toBeVisible();
    expect(await running(page)).toContain('dn-rise');
  });

  test('with no saved choice, the member app and the public site both open dark', async ({ page }) => {
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/dashboard');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.goto('/courses');
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('reduced motion: no animations, final state fully visible', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockSupabase(page, { signedIn: true, member: true });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Welcome back, Ana.' })).toBeVisible();
    expect(await running(page)).toEqual([]);
    const hidden = await page.locator('.motion-print, .motion-page, .motion-fill, .chart-candle, .chart-zone').evaluateAll((els) =>
      els.filter((el) => { const s = getComputedStyle(el); return s.opacity !== '1' || s.clipPath !== 'none' || s.scale !== 'none'; }).length);
    expect(hidden).toBe(0);
  });

  test('landing sections are visible without scrolling under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockSupabase(page);
    await page.goto('/');
    await expect(page.locator('.motion-reveal').first()).toBeVisible();
    const opacities = await page.locator('.motion-reveal').evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((o) => o === '1')).toBe(true);
  });

  test('theme toggle switches theme (with a view transition where supported)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    await mockSupabase(page);
    await page.goto('/');
    const toggle = page.getByRole('button', { name: /theme/ }).first();
    await expect(page.locator('html')).toHaveClass(/dark/); // every page defaults to dark
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
    await toggle.click(); // dark -> light
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    expect(await page.evaluate(() => localStorage.getItem('drienova-theme'))).toBe('light');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
    await toggle.click(); // light -> system (light here)
    await toggle.click(); // system -> dark
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect(await page.evaluate(() => localStorage.getItem('drienova-theme'))).toBe('dark');
  });
});
