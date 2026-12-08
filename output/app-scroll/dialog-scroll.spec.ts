import { expect, test } from '@playwright/test';
import { mockSupabase } from '../../tests/e2e/fixtures';

test('the video editor can reach its last date field and save action', async ({ page }, { project }) => {
  await page.setViewportSize(project.name === 'mobile' ? { width: 390, height: 844 } : { width: 1366, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('drienova-theme', 'light'));
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  await page.goto('/admin/videos');
  await page.getByRole('button', { name: 'Add video' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a video' });
  const body = dialog.locator('.overflow-y-auto');
  await expect.poll(() => body.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0);
  await body.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(dialog.getByLabel('Available until')).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'Save video' })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => dialog.getByLabel('Available until').evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return node === center || node.contains(center);
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
  await page.screenshot({ path: `output/app-scroll/after-video-end-${project.name}.png`, scale: 'css' });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});
