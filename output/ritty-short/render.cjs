const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdir, rename, writeFile } = require('node:fs/promises');
const path = require('node:path');

const root = __dirname;
const art = path.join(root, 'film.js');
const ffmpeg = process.env.RITTY_FFMPEG;
const reference = process.env.RITTY_REFERENCE;
const fps = 30;
const frameCount = 1898;

async function captureSheets(page) {
  const sheets = [
    { name: 'review-01.jpg', width: 176, cols: 5, times: 'first' },
    { name: 'review-02.jpg', width: 176, cols: 5, times: 'second' },
    { name: 'review-actions-01.jpg', width: 270, cols: 3, times: [11.53, 12.41, 13.45, 24.71, 25.12, 25.91] },
    { name: 'review-actions-02.jpg', width: 270, cols: 3, times: [31.95, 32.42, 32.84, 37.48, 37.91, 38.85] }
  ];
  for (const sheet of sheets) {
    const jpg = await page.evaluate(({ width, cols, times }) => {
      if (times === 'first') times = window.shotTimes.slice(0, 15);
      if (times === 'second') times = window.shotTimes.slice(15);
      const height = Math.round(width * 16 / 9);
      const source = document.querySelector('canvas');
      const grid = document.createElement('canvas');
      grid.width = cols * width;
      grid.height = Math.ceil(times.length / cols) * (height + 23);
      const ctx = grid.getContext('2d');
      ctx.fillStyle = '#241a22';
      ctx.fillRect(0, 0, grid.width, grid.height);
      times.forEach((t, i) => {
        const x = i % cols * width;
        const y = Math.floor(i / cols) * (height + 23);
        window.drawFrame(t);
        ctx.drawImage(source, x, y, width, height);
        ctx.font = '13px Consolas';
        ctx.fillStyle = '#f5dfc8';
        ctx.fillText(t.toFixed(2) + ' s', x + 10, y + height + 16);
      });
      return grid.toDataURL('image/jpeg', .93).split(',')[1];
    }, sheet);
    await writeFile(path.join(root, sheet.name), Buffer.from(jpg, 'base64'));
  }
}

async function encode(page) {
  if (!ffmpeg || !reference) throw new Error('Set RITTY_FFMPEG and RITTY_REFERENCE to the local paths.');
  const pending = path.join(root, 'Ritty-Incorruptible-Cashier.rendering.mp4');
  const final = path.join(root, 'Ritty-Incorruptible-Cashier.mp4');
  const encoder = spawn(ffmpeg, [
    '-hide_banner', '-loglevel', 'warning', '-nostdin', '-y',
    '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-i', reference, '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-threads', '6',
    '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart',
    '-metadata', 'title=Ritty and the Incorruptible Cashier', pending
  ], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const done = once(encoder, 'close');
  done.catch(() => {});
  let pipeError;
  encoder.stdin.on('error', error => { pipeError = error; });
  try {
    const batchSize = 12;
    for (let frame = 0; frame < frameCount; frame += batchSize) {
      const images = await page.evaluate(({ start, count, rate }) => {
        const source = document.querySelector('canvas');
        const batch = [];
        for (let i = start; i < start + count; i++) {
          window.drawFrame(i / rate);
          batch.push(source.toDataURL('image/jpeg', .95).split(',')[1]);
        }
        return batch;
      }, { start: frame, count: Math.min(batchSize, frameCount - frame), rate: fps });
      for (const img of images) {
        if (pipeError) throw pipeError;
        const bytes = Buffer.from(img, 'base64');
        await new Promise((resolve, reject) => encoder.stdin.write(bytes, error => error ? reject(error) : resolve()));
      }
      if ((frame + batchSize) % 240 === 0 || frame + batchSize >= frameCount) {
        console.log('Rendered ' + Math.min(frameCount, frame + batchSize) + '/' + frameCount + ' frames');
      }
    }
    encoder.stdin.end();
    const [code] = await done;
    if (code !== 0) throw new Error('FFmpeg exited with ' + code);
    await rename(pending, final);
    console.log(final);
  } catch (error) {
    encoder.stdin.destroy();
    encoder.kill();
    await done.catch(() => {});
    throw error;
  }
}

async function main() {
  await mkdir(root, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu', '--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<!doctype html><meta charset="utf-8"><canvas width="1080" height="1920"></canvas>');
    await page.addScriptTag({ path: art });
    if (process.argv.includes('--stills')) await captureSheets(page);
    else await encode(page);
    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
