// Turns owner-supplied photographs into web-sized monochrome WebP files, using Edge's own encoder
// (no image dependency). Only for photos with a confirmed commercial licence (and model release if a person is shown); never AI-generated images. Record each in docs/legal
// before it ships.
//
// Usage: node scripts/art/process-photos.mjs <source.png> <name> [<source.png> <name> ...]
// Output: apps/web/public/media/photo/<name>-{800,1600}.webp
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

const OUT = resolve(import.meta.dirname, '../../apps/web/public/media/photo');
const WIDTHS = [800, 1600];
const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2) {
  console.error('usage: node scripts/art/process-photos.mjs <source> <name> [<source> <name> ...]');
  process.exit(1);
}

function encode({ dataUrl, width, quality }) {
  return new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.min(width, img.naturalWidth);
      const h = Math.round(img.naturalHeight * (w / img.naturalWidth));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      // Monochrome, so every photograph sits in the same editorial register.
      ctx.filter = 'grayscale(1) contrast(1.06)';
      ctx.drawImage(img, 0, 0, w, h);
      done({ url: canvas.toDataURL('image/webp', quality), w, h });
    };
    img.onerror = () => fail(new Error('could not decode image'));
    img.src = dataUrl;
  });
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><body></body></html>');
  for (let i = 0; i < args.length; i += 2) {
    const [src, name] = [args[i], args[i + 1]];
    const type = extname(src).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
    const dataUrl = `data:${type};base64,${(await readFile(src)).toString('base64')}`;
    for (const width of WIDTHS) {
      const { url, w, h } = await page.evaluate(encode, { dataUrl, width, quality: 0.78 });
      const bytes = Buffer.from(url.split(',')[1], 'base64');
      await writeFile(resolve(OUT, `${name}-${width}.webp`), bytes);
      console.log(`${name}-${width}.webp`.padEnd(26), `${w}x${h}`, `${(bytes.length / 1024).toFixed(0)} kB`);
    }
  }
} finally {
  await browser.close();
}
