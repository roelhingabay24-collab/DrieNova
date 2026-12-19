// Renders DrieNova's background art: decorative images drawn from the product's own material
// (an annotated price chart, a mentor's journal page, film grain). Nothing here is AI-generated and
// nothing is market data: prices come from a seeded random walk shaped like the landing page's
// illustrative EUR/USD example. Same seed, same pixels.
//
// Usage (Windows, needs Edge and the "Ink Free" font that ships with Windows 10+):
//   node scripts/art/render-art.mjs
// Output: apps/web/public/media/art/*.webp (grain.webp is a small tile). Prints the invalidation line's position,
// which the landing hero's HTML overlay uses (see .horizon in styles/index.css).
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const OUT = resolve(import.meta.dirname, '../../apps/web/public/media/art');

const THEMES = {
  dark: {
    up: '#26c08a', down: '#f6656b', grid: 'rgba(130,150,180,0.075)', axis: 'rgba(141,154,176,0.55)',
    band: 'rgba(130,150,180,0.035)', pen: '#e3b34f', ink: '#d9e1ec', paper: '#10161f', paperLine: 'rgba(130,150,180,0.10)',
    grain: [255, 255, 255], grainAlpha: 10,
  },
  light: {
    up: '#0b7a52', down: '#c42a33', grid: 'rgba(13,21,33,0.06)', axis: 'rgba(86,97,115,0.62)',
    band: 'rgba(13,21,33,0.03)', pen: '#b4690e', ink: '#1f3b73', paper: '#fbfaf6', paperLine: 'rgba(31,59,115,0.12)',
    grain: [13, 21, 33], grainAlpha: 9,
  },
};

// Runs in the browser. Everything it needs comes in as arguments.
function draw({ kind, theme: t, seed }) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => { const u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  /** A pen line: several low-alpha passes with hand tremor, so it reads as drawn, not plotted. */
  function pen(points, { color = t.pen, width = 3, wobble = 1.6, passes = 3, alpha = 0.85 } = {}) {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let p = 0; p < passes; p++) {
      ctx.globalAlpha = alpha / passes * 1.6;
      ctx.lineWidth = width * (0.7 + rnd() * 0.5);
      ctx.beginPath();
      points.forEach(([x, y], i) => {
        const jx = x + gauss() * wobble, jy = y + gauss() * wobble;
        if (i === 0) ctx.moveTo(jx, jy); else ctx.lineTo(jx, jy);
      });
      ctx.stroke();
    }
    ctx.restore();
  }
  /** Densify a path so the tremor bends it, rather than only shifting its corners. */
  function along(pts, step = 14) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
      for (let k = 0; k < n; k++) out.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
    }
    out.push(pts.at(-1));
    return out;
  }
  function ellipse(cx, cy, rx, ry, turns = 1.15) {
    const pts = [];
    const start = rnd() * Math.PI * 2;
    for (let a = 0; a <= Math.PI * 2 * turns; a += 0.12) {
      const r = 1 + Math.sin(a * 0.5) * 0.06;
      pts.push([cx + Math.cos(start + a) * rx * r, cy + Math.sin(start + a) * ry * r]);
    }
    return pts;
  }
  function arrowHead(x, y, angle, size = 18) {
    pen([[x - Math.cos(angle - 0.5) * size, y - Math.sin(angle - 0.5) * size], [x, y], [x - Math.cos(angle + 0.5) * size, y - Math.sin(angle + 0.5) * size]], { width: 3 });
  }
  function hand(text, x, y, size = 30, color = t.pen, rotate = -0.03) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rotate);
    ctx.fillStyle = color; ctx.globalAlpha = 0.92;
    ctx.font = `${size}px "Ink Free"`;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  function grain(alpha, rgb) {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rnd() - 0.5) * 2;
      // Grain sits on top of whatever was drawn, including transparent areas, so it reads as one film.
      const a = Math.abs(n) * alpha;
      const base = d[i + 3] / 255;
      const outA = a / 255 + base * (1 - a / 255);
      if (outA <= 0) continue;
      for (let c = 0; c < 3; c++) d[i + c] = (rgb[c] * (a / 255) + d[i + c] * base * (1 - a / 255)) / outA;
      d[i + 3] = outA * 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  /** Fade the image's alpha towards an edge so it dissolves into the page instead of ending in a seam. */
  function fade(edge, size) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const W = canvas.width, H = canvas.height;
    const g = edge === 'top' ? ctx.createLinearGradient(0, 0, 0, size)
      : edge === 'bottom' ? ctx.createLinearGradient(0, H, 0, H - size)
      : edge === 'left' ? ctx.createLinearGradient(0, 0, size, 0) : ctx.createLinearGradient(W, 0, W - size, 0);
    // Eased stops: a two-stop ramp shows a visible band where it ends.
    [[0, 0], [0.2, 0.06], [0.4, 0.22], [0.6, 0.5], [0.8, 0.82], [1, 1]].forEach(([o, a]) => g.addColorStop(o, `rgba(0,0,0,${a})`));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Price path shaped like the landing example: range, sweep of the Asia low, reclaim, retest, trend.
  function series(n, waypoints, vol) {
    const at = (i) => {
      for (let k = 0; k < waypoints.length - 1; k++) {
        const [i0, p0] = waypoints[k], [i1, p1] = waypoints[k + 1];
        if (i >= i0 && i <= i1) { const f = (i - i0) / (i1 - i0); const e = f * f * (3 - 2 * f); return p0 + (p1 - p0) * e; }
      }
      return waypoints.at(-1)[1];
    };
    const out = [];
    let prev = at(0), v = vol;
    for (let i = 0; i < n; i++) {
      v = Math.max(vol * 0.45, Math.min(vol * 2.2, v * (0.86 + rnd() * 0.3)));
      const close = at(i) + gauss() * v;
      const open = prev;
      const high = Math.max(open, close) + Math.abs(gauss()) * v * 0.9;
      const low = Math.min(open, close) - Math.abs(gauss()) * v * 0.9;
      out.push({ open, close, high, low });
      prev = close;
    }
    return out;
  }

  if (kind === 'grain') {
    canvas.width = canvas.height = 160;
    const img = ctx.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rnd() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 9 + rnd() * 13;
    }
    ctx.putImageData(img, 0, 0);
    return { url: canvas.toDataURL('image/webp', 0.6) };
  }

  if (kind === 'horizon') {
    const W = 2400, H = 640, N = 150, cw = (W - 150) / N;
    canvas.width = W; canvas.height = H;
    const lo = 1.0745, hi = 1.0995;
    const top = H * 0.16, bottom = H * 0.9;
    const y = (p) => bottom - (p - lo) / (hi - lo) * (bottom - top);
    const SWEEP = 63, RETEST = 80;
    const c = series(N, [[0, 1.0915], [22, 1.0866], [36, 1.0832], [50, 1.0846], [60, 1.0818], [SWEEP, 1.0814], [70, 1.0850], [76, 1.0861], [RETEST, 1.0843], [96, 1.0884], [104, 1.0872], [120, 1.0912], [128, 1.0898], [149, 1.0962]], 0.00062);
    c[SWEEP].low = 1.0801; c[SWEEP].close = Math.max(c[SWEEP].close, 1.0826);
    c[RETEST].low = Math.min(c[RETEST].low, 1.0839);
    // The stop is never touched after the sweep: this example idea stays valid.
    for (let i = SWEEP + 1; i < N; i++) c[i].low = Math.max(c[i].low, 1.0818);

    // Asia sessions, every 24 one-hour candles, shaded like a chart's session overlay.
    ctx.font = '500 20px "Segoe UI", system-ui, sans-serif';
    for (let d = 6; d < N; d += 24) {
      ctx.fillStyle = t.band; ctx.fillRect(d * cw, 0, 8 * cw, H);
      ctx.fillStyle = t.axis; ctx.globalAlpha = 0.7; ctx.fillText('Asia', d * cw + 10, H - 22); ctx.globalAlpha = 1;
    }
    // Grid and price axis.
    ctx.strokeStyle = t.grid; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += cw * 6) { ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, H); ctx.stroke(); }
    ctx.font = '20px "Cascadia Mono", Consolas, monospace';
    for (let p = 1.0760; p < hi; p += 0.0025) {
      const yy = Math.round(y(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W - 110, yy); ctx.stroke();
      ctx.fillStyle = t.axis; ctx.fillText(p.toFixed(4), W - 96, yy + 7);
    }
    // Candles.
    c.forEach((k, i) => {
      const x = i * cw + cw / 2, up = k.close >= k.open;
      ctx.strokeStyle = ctx.fillStyle = up ? t.up : t.down;
      ctx.globalAlpha = 0.78;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, y(k.high)); ctx.lineTo(Math.round(x) + 0.5, y(k.low)); ctx.lineWidth = 2; ctx.stroke();
      const bt = y(Math.max(k.open, k.close)), bb = y(Math.min(k.open, k.close));
      ctx.fillRect(Math.round(x - cw * 0.32), bt, Math.round(cw * 0.64), Math.max(2, bb - bt));
    });
    ctx.globalAlpha = 1;

    // The mentor's markup, in pen.
    const sx = SWEEP * cw + cw / 2, sy = y(1.0801);
    pen(ellipse(sx, sy - 6, 34, 26));
    hand('swept the Asia low', sx - 300, sy + 56, 32, t.pen, -0.02);
    pen(along([[sx - 70, sy + 30], [sx - 30, sy + 14]]), { width: 2.6 }); arrowHead(sx - 30, sy + 14, -0.38, 14);
    const rx = RETEST * cw + cw / 2, ry = y(c[RETEST].low);
    hand('retest', rx + 26, ry + 62, 32, t.pen, -0.05);
    pen(along([[rx + 30, ry + 40], [rx + 6, ry + 12]]), { width: 2.6 }); arrowHead(rx + 6, ry + 12, -2.2, 14);
    // Range box, drawn loosely by hand.
    const r0 = 40 * cw, r1 = 61 * cw, rt = y(1.0858), rb = y(1.0812);
    pen(along([[r0, rt], [r1, rt + 3], [r1 + 2, rb], [r0 - 2, rb - 2], [r0, rt]], 18), { width: 2.4, alpha: 0.55 });
    hand('range', r0 + 10, rt - 14, 28, t.pen, -0.04);
    // Targets, ticked where price reached them.
    for (const [label, p, i] of [['T1', 1.0905, 121], ['T2', 1.0960, 147]]) {
      const tx = i * cw, ty = y(p);
      pen(along([[tx - 70, ty], [tx + 18, ty + 2]]), { width: 2.4, alpha: 0.7 });
      hand(label, tx - 112, ty - 12, 30, t.pen, 0);
    }

    fade('top', H * 0.45);
    fade('left', 220);
    fade('right', 160);
    // No baked grain: it bloats a transparent WebP. The page lays one shared grain tile over everything.
    return { url: canvas.toDataURL('image/webp', 0.86), invalidation: y(1.0798) / H, entry: y(1.0842) / H, sweepX: sx / W };
  }

  if (kind === 'journal') {
    const W = 1400, H = 1800;
    canvas.width = W; canvas.height = H;
    ctx.fillStyle = t.paper; ctx.fillRect(0, 0, W, H);
    // Paper fibres: short faint strokes in random directions.
    for (let i = 0; i < 1600; i++) {
      const x = rnd() * W, yy = rnd() * H, a = rnd() * Math.PI, l = 4 + rnd() * 16;
      ctx.strokeStyle = t.paperLine; ctx.globalAlpha = 0.35 + rnd() * 0.4; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + Math.cos(a) * l, yy + Math.sin(a) * l); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Dot grid, 5 mm pitch.
    ctx.fillStyle = t.paperLine;
    for (let x = 60; x < W; x += 44) for (let yy = 60; yy < H; yy += 44) { ctx.beginPath(); ctx.arc(x, yy, 2.1, 0, Math.PI * 2); ctx.fill(); }

    hand('Tue · EUR/USD · 4H', 140, 210, 54, t.ink, -0.015);
    pen(along([[140, 236], [660, 240]]), { color: t.ink, width: 2.4, alpha: 0.55 });

    // A hand-sketched chart: wobbly candles, not a screenshot.
    const c = series(26, [[0, 1.0880], [8, 1.0838], [12, 1.0806], [14, 1.0840], [17, 1.0846], [19, 1.0842], [25, 1.0902]], 0.0008);
    c[12].low = 1.0800;
    for (let i = 13; i < c.length; i++) c[i].low = Math.max(c[i].low, 1.0812);
    c[25].high = Math.min(c[25].high, 1.0912); c[25].close = Math.min(c[25].close, 1.0906);
    const lo = 1.0785, hi = 1.0915, x0 = 160, cw = 40, top = 340, bottom = 880;
    const y = (p) => bottom - (p - lo) / (hi - lo) * (bottom - top);
    c.forEach((k, i) => {
      const x = x0 + i * cw, up = k.close >= k.open, col = up ? t.up : t.down;
      pen(along([[x, y(k.high)], [x, y(k.low)]], 10), { color: col, width: 2.2, wobble: 0.9, passes: 2 });
      const bt = y(Math.max(k.open, k.close)), bb = Math.max(bt + 8, y(Math.min(k.open, k.close)));
      pen(along([[x - 12, bt], [x + 12, bt], [x + 12, bb], [x - 12, bb], [x - 12, bt]], 8), { color: col, width: 2.4, wobble: 0.9, passes: 2 });
      if (up) return;
      ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = col; ctx.fillRect(x - 11, bt + 1, 22, bb - bt - 2); ctx.restore();
    });
    const lx = x0 + 26 * cw;
    for (const [p, label, col] of [[1.0842, 'entry', t.ink], [1.0798, 'wrong below', t.down], [1.0905, 'T1', t.up]]) {
      const yy = y(p);
      const dash = [];
      for (let x = x0 - 30; x < lx; x += 34) dash.push([[x, yy], [x + 20, yy]]);
      dash.forEach((d) => pen(d, { color: col, width: 2.2, wobble: 0.7, passes: 2 }));
      hand(label, lx + 14, yy + 10, 34, col, 0);
    }
    pen(ellipse(x0 + 12 * cw, y(1.0800) + 6, 34, 26), { color: t.pen });

    const lines = [
      ['Entry   1.0842   retest of the range', t.ink],
      ['Stop    1.0798   wrong below the sweep', t.ink],
      ['T1 1.0905  ·  T2 1.0960', t.ink],
      ['Why: swept the Asia low, reclaimed the range.', t.ink],
      ['Risk 0.5%. Stop set before entry, never widened.', t.ink],
      ['After T1: stop to entry.', t.pen],
    ];
    lines.forEach(([text, col], i) => hand(text, 140, 1040 + i * 104, 46, col, (rnd() - 0.5) * 0.02));
    pen(along([[136, 1374], [660, 1380]]), { color: t.pen, width: 3, alpha: 0.7 });

    grain(t.grainAlpha + 4, t.grain);
    return { url: canvas.toDataURL('image/webp', 0.74) };
  }
  throw new Error('unknown kind ' + kind);
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><body></body></html>');
  const fonts = await page.evaluate(async () => {
    await document.fonts.load('32px "Ink Free"');
    return document.fonts.check('32px "Ink Free"');
  });
  if (!fonts) console.warn('warning: the "Ink Free" font was not found; handwriting falls back to a default face');
  const save = async (name, url) => {
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    await writeFile(resolve(OUT, name), bytes);
    console.log(name.padEnd(22), `${(bytes.length / 1024).toFixed(0)} kB`);
  };
  await save('grain.webp', (await page.evaluate(draw, { kind: 'grain', theme: THEMES.dark, seed: 7 })).url);
  for (const [name, theme] of Object.entries(THEMES)) {
    const h = await page.evaluate(draw, { kind: 'horizon', theme, seed: 20261219 });
    await save(`horizon-${name}.webp`, h.url);
    if (name === 'dark') console.log('horizon lines (fraction of height): invalidation', h.invalidation.toFixed(4), 'entry', h.entry.toFixed(4), 'sweep x', h.sweepX.toFixed(4));
    await save(`journal-${name}.webp`, (await page.evaluate(draw, { kind: 'journal', theme, seed: 1084 })).url);
  }
} finally {
  await browser.close();
}
