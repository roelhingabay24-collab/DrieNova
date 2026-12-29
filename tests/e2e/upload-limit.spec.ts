import { closeSync, ftruncateSync, mkdirSync, openSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { mockSupabase } from './fixtures';

test('a video over the 50 MB Supabase limit is refused before any upload, with the fix', async ({ page }, info) => {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  let uploads = 0;
  await page.route('**/storage/v1/object/library-media/**', (r) => { uploads++; return r.fulfill({ json: {} }); });
  const path = info.outputPath('too-big.mp4');
  mkdirSync(info.outputDir, { recursive: true });
  const fd = openSync(path, 'w');
  ftruncateSync(fd, 98 * 1024 * 1024);
  closeSync(fd);

  await page.goto('/admin/videos');
  await page.getByRole('button', { name: 'Add video' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('MP4 or WebM, up to 50 MB.')).toBeVisible();
  await dialog.locator('input[type=file][accept*="video/mp4"]').setInputFiles(path);
  await expect(dialog.getByText(/This file is 98\.0 MB\. The limit is 50 MB\. Compress it first/)).toBeVisible();
  await page.screenshot({ path: `tests/e2e/screenshots/${info.project.name}-upload-limit.png` });
  expect(uploads).toBe(0);
});
