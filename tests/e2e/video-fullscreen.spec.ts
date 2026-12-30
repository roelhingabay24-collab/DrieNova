import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// SYNTHETIC published membership video the member may watch, served from the app's own intro clip.
const video = {
  id: 'v1', title: 'ICT Macro', description: '', category: 'tutorial', access: 'membership', course_id: null,
  object_path: 'videos/v1.mp4', thumbnail_path: null, duration_seconds: 480, publish_at: null, expires_at: null,
  created_at: '2026-12-14T00:00:00Z', can_watch: true, courses: null,
};

async function openVideo(page: Page) {
  await mockSupabase(page, { signedIn: true, member: true });
  await page.route('https://fixture.supabase.test/rest/v1/videos**', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().headers()['accept']?.includes('vnd.pgrst.object') ? video : [video]) }));
  await page.route('https://fixture.supabase.test/functions/v1/get-signed-media**', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: '/media/drienova-intro.mp4', mediaType: 'video/mp4', expiresIn: 300 }) }));
  await page.goto('/videos/v1');
  await expect(page.locator('video')).toBeVisible();
}

const fullscreenClass = (page: Page) => page.evaluate(() => document.fullscreenElement?.className ?? null);

test('the controls lie on the picture and stay with it in full screen', async ({ page }) => {
  await openVideo(page);
  // Our controls replace the browser's own.
  await expect(page.locator('video')).not.toHaveAttribute('controls');
  const inside = await page.evaluate(() => {
    const box = document.querySelector('video')!.getBoundingClientRect();
    return [...document.querySelectorAll('.player-chrome button, .player-chrome input')].filter((el) => el.checkVisibility())
      .every((el) => { const r = el.getBoundingClientRect(); return r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right; });
  });
  expect(inside).toBe(true);

  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect.poll(() => fullscreenClass(page)).toContain('video-stage');
  await expect(page.getByRole('button', { name: 'Rewind 10 seconds' })).toBeVisible();

  // Controls work while in full screen.
  await page.getByRole('button', { name: 'Speed: 1×' }).click();
  await page.getByRole('group', { name: 'Playback speed' }).getByRole('button', { name: '1.5×' }).click();
  await expect(page.getByRole('button', { name: 'Speed: 1.5×' })).toBeVisible();
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.5);

  // F leaves full screen again (and enters it the same way).
  await page.keyboard.press('f');
  await expect.poll(() => fullscreenClass(page)).toBeNull();
  await page.keyboard.press('f');
  await expect.poll(() => fullscreenClass(page)).toContain('video-stage');
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await page.getByRole('button', { name: 'Exit full screen' }).click();
  await expect.poll(() => fullscreenClass(page)).toBeNull();
});

test('each control shows its shortcut key only while it is hovered or focused', async ({ page }) => {
  test.skip(test.info().project.name === 'mobile', 'Hover hints are for mouse and keyboard users.');
  await openVideo(page);
  const rewind = page.getByRole('button', { name: 'Rewind 10 seconds' });
  await expect(rewind).toHaveAttribute('aria-keyshortcuts', 'J');
  await expect(page.getByRole('button', { name: 'Full screen' })).toHaveAttribute('aria-keyshortcuts', 'F');

  const rewindHint = page.locator('span[aria-hidden]', { hasText: 'Back 10s' });
  const forwardHint = page.locator('span[aria-hidden]', { hasText: 'Forward 10s' });
  await expect(rewindHint).toHaveCSS('opacity', '0');

  await rewind.hover();
  await expect(rewindHint).toHaveCSS('opacity', '1');
  await expect(forwardHint).toHaveCSS('opacity', '0');

  // Keyboard focus shows the hint of the focused control only.
  await page.mouse.move(0, 0);
  await rewind.focus();
  await page.keyboard.press('Tab');
  await expect(forwardHint).toHaveCSS('opacity', '1');
  await expect(rewindHint).toHaveCSS('opacity', '0');
});

const time = (page: Page) => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime);

test('the controls fade while playing and come back; jumps and the timeline move the video', async ({ page }) => {
  await openVideo(page);
  const chrome = page.locator('.player-chrome');
  await expect(chrome).toHaveCSS('opacity', '1');
  await page.locator('video').evaluate((v: HTMLVideoElement) => { v.muted = true; });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(chrome).toHaveCSS('opacity', '0', { timeout: 8000 });

  await page.keyboard.press('k');
  await expect(chrome).toHaveCSS('opacity', '1');
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

  await page.getByRole('slider', { name: 'Seek' }).fill('20');
  await expect.poll(() => time(page)).toBeCloseTo(20, 0);
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click();
  await expect.poll(() => time(page)).toBeCloseTo(30, 0);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => time(page)).toBeCloseTo(25, 0);
  await page.keyboard.press('j');
  await expect.poll(() => time(page)).toBeCloseTo(15, 0);
});

test('on a phone a tap shows the controls and a double tap skips', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'Touch behaviour.');
  await openVideo(page);
  await page.locator('video').evaluate((v: HTMLVideoElement) => { v.muted = true; return v.play(); });
  const chrome = page.locator('.player-chrome');
  await expect(chrome).toHaveCSS('opacity', '0', { timeout: 8000 });
  const box = (await page.locator('video').boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 30);
  await expect(chrome).toHaveCSS('opacity', '1');
  await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

  const before = await time(page);
  await page.touchscreen.tap(box.x + box.width * 0.85, box.y + 30);
  await page.touchscreen.tap(box.x + box.width * 0.85, box.y + 30);
  await expect.poll(() => time(page)).toBeGreaterThan(before + 9);
});
