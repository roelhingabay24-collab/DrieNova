// Captures screenshots of the real member app for the landing page, running against the synthetic
// Playwright fixtures (tests/e2e/fixtures.ts): the UI is real, the data is sample data, and the page
// says so. Needs Node 22.6+ (it imports a .ts file) and Edge.
//
// Usage: node scripts/art/capture-product.mjs
// Output: apps/web/public/media/product/<name>-1600.webp (dashboard, courses, videos, charts)
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { mockSupabase } from '../../tests/e2e/fixtures.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = resolve(ROOT, 'apps/web/public/media/product');
process.env.VITE_SUPABASE_URL = 'https://fixture.supabase.test';
process.env.VITE_SUPABASE_ANON_KEY = 'fixture-anon-key';

const SHOTS = [
  { name: 'dashboard', path: '/dashboard', ready: /Hi, |Welcome back/ },
  { name: 'courses', path: '/learn', ready: /Price Action 101/ },
  { name: 'videos', path: '/videos', ready: /Reading a liquidity sweep/, videos: true },
  { name: 'charts', path: '/charts', ready: /Liquidity sweep and reclaim/ },
];

const day = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const video = (id, title, category, minutes, age, description) => ({ id, title, description, category, access: 'all_members', course_id: null,
  object_path: `videos/${id}.mp4`, thumbnail_path: null, duration_seconds: minutes * 60, publish_at: day(-age), expires_at: null, created_at: day(-age), can_watch: true, courses: null });
const SAMPLE_VIDEOS = [
  video('v1', 'Reading a liquidity sweep', 'tutorial', 9, 2, 'Where stops rest, how they are taken, and what confirms the move.'),
  video('v2', 'Position size from the stop', 'risk_management', 7, 5, 'Work out size from the distance to the stop, before the entry.'),
  video('v3', 'Weekly market review', 'market_review', 14, 6, 'The week on the 4H: structure, ranges and what changed.'),
  video('v4', 'Fair value gaps, step by step', 'strategy', 11, 9, 'Spotting an imbalance and when it is no longer valid.'),
];

await mkdir(OUT, { recursive: true });
const server = await createServer({ root: resolve(ROOT, 'apps/web'), server: { host: '127.0.0.1', port: 5296, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
try {
  for (const shot of SHOTS) {
    const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:5296', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await mockSupabase(page, { signedIn: true, member: true });
    // SAMPLE video rows for the screenshot only (the test fixtures have none).
    if (shot.videos) await page.route('https://fixture.supabase.test/rest/v1/videos*', (route) => route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'content-range': '0-3/4' }, body: JSON.stringify(SAMPLE_VIDEOS),
    }));
    await page.goto(shot.path);
    await page.getByText(shot.ready).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const png = await page.screenshot({ type: 'png' });
    // Re-encode as WebP in the browser (no image dependency).
    const url = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const w = 1600, h = Math.round(img.naturalHeight * (w / img.naturalWidth));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/webp', 0.82);
    }, png.toString('base64'));
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    await writeFile(resolve(OUT, `${shot.name}-1600.webp`), bytes);
    console.log(`${shot.name}-1600.webp`.padEnd(24), `${(bytes.length / 1024).toFixed(0)} kB`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
