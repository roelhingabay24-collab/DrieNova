import { closeSync, ftruncateSync, mkdirSync, openSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mockSupabase } from './fixtures';

// SYNTHETIC TEST DATA: a sample file and a stand-in for the R2 address. No request leaves this computer.
const R2 = 'https://acct.r2.cloudflarestorage.test';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

function bigFile(info: TestInfo, mb: number) {
  const path = info.outputPath('lesson.mp4');
  mkdirSync(info.outputDir, { recursive: true });
  const fd = openSync(path, 'w');
  ftruncateSync(fd, mb * 1024 * 1024);
  closeSync(fd);
  return path;
}

async function open(page: Page, opts: { put?: number; refuse?: string } = {}) {
  await mockSupabase(page, { signedIn: true, admin: true, aal: 'aal2' });
  await page.route('**/rest/v1/rpc/admin_video_storage', (r) => r.fulfill({ json: { on_r2: true, used_bytes: 1_200_000_000, limit_bytes: 9_000_000_000 } }));
  const calls: Record<string, unknown>[] = [];
  const saved: Record<string, unknown>[] = [];
  const put: { url: string; type: string | undefined }[] = [];
  let supabaseUploads = 0;
  await page.route('**/functions/v1/video-storage', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const body = r.request().postDataJSON() as Record<string, unknown>;
    calls.push(body);
    if (opts.refuse && body.action === 'upload') return r.fulfill({ status: 409, headers: cors, json: { error: 'r2_full', message: opts.refuse } });
    return r.fulfill({ headers: cors, json: body.action === 'upload' ? { url: `${R2}/b/${String(body.path)}?signed` } : { deleted: true } });
  });
  await page.route(`${R2}/**`, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    put.push({ url: r.request().url(), type: r.request().headers()['content-type'] });
    return r.fulfill({ status: opts.put ?? 200, headers: cors });
  });
  await page.route('**/storage/v1/object/library-media/**', (r) => { supabaseUploads++; return r.fulfill({ json: {} }); });
  await page.route('**/rest/v1/videos?**', (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: [] });
    saved.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({ status: 201, json: { id: 'v1' } });
  });
  await page.goto('/admin/videos');
  await page.getByRole('button', { name: 'Add video' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('up to 1 GB. Video storage used: 1.2 of 9 GB.')).toBeVisible();
  return { dialog, calls, saved, put, supabaseUploads: () => supabaseUploads };
}

test('a 98 MB video goes to R2 and is saved with its place', async ({ page }, info) => {
  const t = await open(page);
  await t.dialog.getByRole('textbox', { name: /^Title/ }).fill('Reading candles');
  await t.dialog.locator('input[type=file][accept*="video/mp4"]').setInputFiles(bigFile(info, 98));
  await page.screenshot({ path: `output/r2/form-${info.project.name}.png` });
  await t.dialog.getByRole('button', { name: 'Save video' }).click({ timeout: 20_000 });
  await expect(t.dialog).toBeHidden({ timeout: 30_000 });
  expect(t.calls).toEqual([{ action: 'upload', path: expect.stringMatching(/^videos\/[0-9a-f-]+\.mp4$/), size: 98 * 1024 * 1024, type: 'video/mp4' }]);
  expect(t.put).toEqual([{ url: `${R2}/b/${String(t.calls[0]!.path)}?signed`, type: 'video/mp4' }]);
  expect(t.saved[0]).toMatchObject({ bucket: 'r2', object_path: t.calls[0]!.path });
  expect(t.supabaseUploads()).toBe(0);
});

test('a failed upload saves nothing and gives its space back', async ({ page }, info) => {
  const t = await open(page, { put: 403 });
  await t.dialog.getByRole('textbox', { name: /^Title/ }).fill('Reading candles');
  await t.dialog.locator('input[type=file][accept*="video/mp4"]').setInputFiles(bigFile(info, 1));
  await t.dialog.getByRole('button', { name: 'Save video' }).click({ timeout: 20_000 });
  await expect(t.dialog.getByText('Video upload failed: Cloudflare refused the upload (403). Try again.')).toBeVisible();
  expect(t.calls.map((c) => c.action)).toEqual(['upload', 'delete']);
  expect(t.calls[1]!.path).toBe(t.calls[0]!.path);
  expect(t.saved).toEqual([]);
});

test('full storage is explained and nothing is sent', async ({ page }, info) => {
  const t = await open(page, { refuse: 'There is not enough free video storage left. Delete videos you no longer need, then try again.' });
  await t.dialog.getByRole('textbox', { name: /^Title/ }).fill('Reading candles');
  await t.dialog.locator('input[type=file][accept*="video/mp4"]').setInputFiles(bigFile(info, 1));
  await t.dialog.getByRole('button', { name: 'Save video' }).click({ timeout: 20_000 });
  await expect(t.dialog.getByText('There is not enough free video storage left.')).toBeVisible();
  expect(t.put).toEqual([]);
  expect(t.saved).toEqual([]);
});
