import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './fixtures';

// SYNTHETIC TEST DATA: fixture charts from fixtures.ts; the chart image is a generated 1x1 PNG.
const member = { signedIn: true, member: true } as const;
const lapsed = { signedIn: true } as const;
const staff = { signedIn: true, admin: true, aal: 'aal2' } as const;
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test('members open the chart library from the menu, filter it, view and download a chart', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, member);
  const signed: string[] = [];
  await page.route('**/functions/v1/get-signed-media', (route) => {
    const body = route.request().postDataJSON() as { kind: string; id: string };
    signed.push(`${body.kind}:${body.id}`);
    return route.fulfill({ json: { url: `data:image/png;base64,${PNG_1PX}`, mediaType: 'image', expiresIn: 300 } });
  });

  await page.goto('/dashboard');
  // Phones keep Charts under Menu (ADR 0020); the computer sidebar lists it directly.
  const phone = test.info().project.name === 'mobile';
  if (phone) await page.getByRole('link', { name: 'Menu', exact: true }).filter({ visible: true }).click();
  await page.getByRole('link', { name: /^Chart(s| library)$/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/charts$/);
  await expect(page.getByRole('link', { name: phone ? 'Menu' : /^Chart(s| library)$/ }).filter({ visible: true }).first()).toHaveAttribute('aria-current', 'page');
  const list = page.getByRole('list', { name: 'Charts' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  expect(signed.filter((k) => k.startsWith('library_chart:'))).toEqual([]); // listing the library makes no media requests

  await page.getByRole('combobox', { name: 'Setup' }).selectOption('breakout');
  await expect(page).toHaveURL(/\/charts\?setup=breakout/);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page).toHaveURL(/\/charts$/);
  await noOverflow(page);

  await list.getByRole('button', { name: 'View chart: Liquidity sweep and reclaim' }).click();
  const viewer = page.getByRole('dialog', { name: 'Library chart' });
  await expect(viewer.getByRole('img', { name: /Reversal chart for EUR\/USD on the 1H timeframe/ })).toBeVisible();
  expect(signed.filter((k) => k.startsWith('library_chart:'))).toEqual(['library_chart:chart-1']);
  await expect(viewer.getByText('What to notice:')).toBeVisible();
  await expect(viewer.getByRole('link', { name: 'Related lesson: Reading liquidity' })).toHaveAttribute('href', '/courses/price-action-101/lessons/l1');
  await expect(viewer.getByRole('link', { name: 'Related journal entry' })).toHaveCount(0); // journal switched off
  const download = page.waitForEvent('download');
  await viewer.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('EURUSD-1H-liquidity-sweep-and-reclaim.webp');
  await page.screenshot({ path: `tests/e2e/screenshots/${test.info().project.name}-chart-viewer.png` });
  await viewer.getByRole('button', { name: 'Close chart' }).click();

  await page.goto('/trades?view=charts'); // old link
  await expect(page).toHaveURL(/\/charts$/);
  await expect(page.getByRole('list', { name: 'Charts' }).getByRole('listitem')).toHaveCount(2);
  await page.screenshot({ path: `tests/e2e/screenshots/${test.info().project.name}-chart-library.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('accounts without an active membership see charts locked with an upgrade link', async ({ page }) => {
  await mockSupabase(page, lapsed);
  let signRequests = 0;
  await page.route('**/functions/v1/get-signed-media', (route) => { signRequests += 1; return route.fulfill({ status: 403, json: {} }); });
  await page.goto('/charts');
  const row = page.getByRole('list', { name: 'Charts' }).getByRole('listitem').filter({ hasText: 'Liquidity sweep and reclaim' });
  await expect(row.getByText('Membership needed')).toBeVisible();
  await expect(row.getByRole('link', { name: 'Upgrade to view' })).toHaveAttribute('href', '/membership');
  await expect(row.getByRole('button', { name: /View chart/ })).toHaveCount(0);
  expect(signRequests).toBe(0);
});

test('admins upload a chart that is resized, watermarked and saved with a normalised symbol', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mockSupabase(page, staff);
  const uploads: { path: string; type: string }[] = [];
  await page.route('**/storage/v1/object/chart-library/**', (route) => {
    uploads.push({ path: new URL(route.request().url()).pathname.replace('/storage/v1/object/chart-library/', ''), type: route.request().headers()['content-type'] ?? '' });
    return route.fulfill({ json: { Key: 'chart-library/x', Id: 'obj-1' } });
  });
  let inserted: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/chart_library?**', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    inserted = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ json: { id: 'chart-new' } });
  });

  await page.goto('/admin/charts');
  await expect(page.getByRole('table', { name: 'Library charts' }).getByText('Liquidity sweep and reclaim')).toBeVisible();
  await page.getByRole('button', { name: 'Add chart' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a chart' });
  await dialog.getByRole('button', { name: 'Publish chart' }).click();
  await expect(dialog.getByText('Add the chart image.')).toBeVisible();

  // A 2400x1200 source must come out at 2000x1000 with the watermark drawn in the browser.
  const big = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 2400; c.height = 1200;
    const ctx = c.getContext('2d')!; ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, 2400, 1200);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await dialog.locator('input[type=file]').setInputFiles({ name: 'setup.png', mimeType: 'image/png', buffer: Buffer.from(big) });
  await expect(dialog.getByText(/Ready: 2000×1000, \d+ KB, watermarked\./)).toBeVisible();
  // The source was one flat colour; the prepared image must differ in the bottom-right watermark area only.
  const pixels = await dialog.getByRole('img', { name: 'Chart preview with watermark' }).evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0);
    const spread = (x: number, y: number, w: number, h: number) => {
      const d = ctx.getImageData(x, y, w, h).data; let min = 255, max = 0;
      for (let i = 0; i < d.length; i += 4) { min = Math.min(min, d[i]!); max = Math.max(max, d[i]!); }
      return max - min;
    };
    return { size: [c.width, c.height], corner: spread(c.width - 600, c.height - 90, 560, 60), topLeft: spread(20, 20, 560, 60) };
  });
  expect(pixels.size).toEqual([2000, 1000]);
  expect(pixels.corner).toBeGreaterThan(80);
  expect(pixels.topLeft).toBeLessThan(8);

  await dialog.getByRole('textbox', { name: /^Title/ }).fill('Range high retest');
  await dialog.getByRole('textbox', { name: /^Symbol/ }).fill(' btc usdt ');
  await dialog.getByRole('combobox', { name: 'Timeframe' }).selectOption('4H');
  await dialog.getByRole('combobox', { name: 'Setup' }).selectOption('breakout');
  await dialog.getByRole('textbox', { name: /^What to notice/ }).fill('Old resistance turned support on the retest.');
  await expect(dialog.getByText('Enter a title (3 to 120 characters).')).toHaveCount(0); // fixed fields drop their old errors
  await expect(dialog.getByText('chart-watermarked.', { exact: false })).toBeVisible();
  await page.screenshot({ path: `tests/e2e/screenshots/${test.info().project.name}-admin-chart-editor.png` });
  await dialog.getByRole('button', { name: 'Publish chart' }).click();

  await expect(page.getByText('Chart published to the library.')).toBeVisible();
  expect(uploads).toHaveLength(1);
  expect(uploads[0]!.path).toMatch(/^library\/[0-9a-f-]{36}\.(webp|jpg)$/);
  expect(inserted).toMatchObject({
    title: 'Range high retest', symbol: 'BTCUSDT', timeframe: '4H', setup: 'breakout',
    note: 'Old resistance turned support on the retest.', image_path: uploads[0]!.path, lesson_id: null, trade_id: null,
  });
  expect(typeof inserted!.published_at).toBe('string');
  expect(errors).toEqual([]);
});

test('a server without the chart library table says the feature is not set up, not "Something went wrong"', async ({ page }) => {
  await mockSupabase(page, member);
  // What hosted Supabase returned on 2026-12-16 before migration 20261214002200 was applied.
  await page.route('https://fixture.supabase.test/rest/v1/chart_library**', (route) => route.fulfill({
    status: 404, contentType: 'application/json',
    body: JSON.stringify({ code: 'PGRST205', details: null, hint: null, message: "Could not find the table 'public.chart_library' in the schema cache" }),
  }));
  await page.goto('/charts');
  await expect(page.getByText('This could not be loaded')).toBeVisible();
  await expect(page.getByText('This feature is not set up on the server yet. Please contact support.')).toBeVisible();
  await expect(page.getByText('Something went wrong.')).toHaveCount(0);
});
