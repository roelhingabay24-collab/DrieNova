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

test('full screen keeps the speed, skip and shortcut controls with the video', async ({ page }) => {
  await openVideo(page);
  // The native button would full-screen the bare video and leave the controls behind.
  await expect(page.locator('video')).toHaveAttribute('controlslist', /nofullscreen/);

  await page.getByRole('button', { name: 'Full screen' }).click();
  await expect.poll(() => fullscreenClass(page)).toContain('video-stage');
  await expect(page.getByRole('group', { name: 'Playback speed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rewind 10 seconds' })).toBeVisible();

  // Controls work while in full screen.
  await page.getByRole('button', { name: '1.5×' }).click();
  await expect(page.getByRole('button', { name: '1.5×' })).toHaveAttribute('aria-pressed', 'true');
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
