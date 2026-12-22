// WCAG 2.2 contrast check for every text/background token pair (product + design-lab concepts).
// Usage: node scripts/check-contrast.mjs apps/web/src/styles/index.css apps/web/src/features/design-lab/lab.css
import { readFileSync } from 'node:fs';
const [prodPath, labPath] = process.argv.slice(2);
const lum = (hex) => {
  const n = hex.replace('#', '');
  const f = n.length === 3 ? n.split('').map((c) => c + c).join('') : n;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
};
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const parse = (css, sel) => {
  const start = css.indexOf(sel + ' {');
  if (start < 0) throw new Error('missing ' + sel);
  const body = css.slice(start, css.indexOf('}', start));
  const o = {};
  for (const [, k, v] of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})/g)) o[k] = v;
  return o;
};
const rows = [];
const prod = readFileSync(prodPath, 'utf8');
const pl = parse(prod, ':root');
const pd = { ...pl, ...parse(prod, '.dark') };
for (const [name, t] of [['product light', pl], ['product dark', pd]]) {
  for (const [k, a, b] of [['ink/bg', 'ink', 'bg'], ['muted/bg', 'muted', 'bg'], ['muted/surface', 'muted', 'surface'], ['muted/surface-2', 'muted', 'surface-2'],
    ['accent-ink/accent', 'accent-ink', 'accent'], ['accent-text/surface', 'accent-text', 'surface'], ['accent-text/accent-soft', 'accent-text', 'accent-soft'],
    ['long/surface', 'long', 'surface'], ['short/surface', 'short', 'surface'], ['long/long-soft', 'long', 'long-soft'], ['short/short-soft', 'short', 'short-soft'], ['warn/warn-soft', 'warn', 'warn-soft'],
    ['chart-ink/chart-bg', 'chart-ink', 'chart-bg'], ['chart-muted/chart-bg', 'chart-muted', 'chart-bg'], ['chart-text/chart-bg', 'chart-text', 'chart-bg'],
    ['chart-accent/chart-bg', 'chart-accent', 'chart-bg'], ['chart-up-text/chart-bg', 'chart-up-text', 'chart-bg'], ['chart-down-text/chart-bg', 'chart-down-text', 'chart-bg']])
    rows.push([name, k, cr(t[a], t[b])]);
}
// The landing page's pure-black dark palette (.dark .landing-noir) layered over the product dark tokens.
const noir = { ...pd, ...parse(prod, '.dark .landing-noir') };
for (const [k, a, b] of [['ink/bg', 'ink', 'bg'], ['muted/bg', 'muted', 'bg'], ['muted/surface', 'muted', 'surface'], ['muted/surface-2', 'muted', 'surface-2'],
  ['ink/surface-2', 'ink', 'surface-2'], ['accent-text/bg', 'accent-text', 'bg'], ['accent-ink/accent', 'accent-ink', 'accent'], ['long/bg', 'long', 'bg'], ['short/bg', 'short', 'bg'], ['gold/bg', 'gold', 'bg'], ['warn/bg', 'warn', 'bg'],
  ['accent-text/surface', 'accent-text', 'surface'], ['accent-text/accent-soft', 'accent-text', 'accent-soft'], ['long/surface', 'long', 'surface'], ['short/surface', 'short', 'surface'], ['warn/surface', 'warn', 'surface'],
  ['chart-bg/chart-up', 'chart-bg', 'chart-up'], ['chart-bg/chart-down', 'chart-bg', 'chart-down'],
  ['short/short-soft', 'short', 'short-soft'], ['chart-text/chart-bg', 'chart-text', 'chart-bg'], ['chart-muted/chart-bg', 'chart-muted', 'chart-bg'],
  ['chart-accent/chart-bg', 'chart-accent', 'chart-bg'], ['chart-up-text/chart-bg', 'chart-up-text', 'chart-bg'], ['chart-down-text/chart-bg', 'chart-down-text', 'chart-bg']])
  rows.push(['landing noir', k, cr(noir[a], noir[b])]);
// The price list on light paper (.landing-paper), in both themes.
const paper = { ...pl, ...parse(prod, '.landing-paper') };
for (const [k, a, b] of [['ink/bg', 'ink', 'bg'], ['muted/bg', 'muted', 'bg'], ['accent-text/bg', 'accent-text', 'bg'], ['accent-ink/accent', 'accent-ink', 'accent']])
  rows.push(['landing paper', k, cr(paper[a], paper[b])]);
const lab = readFileSync(labPath, 'utf8');
for (const c of ['desk', 'clock', 'ledger', 'brief', 'floor']) {
  const l = parse(lab, `[data-concept='${c}']`);
  const d = { ...l, ...parse(lab, `.dark [data-concept='${c}']`) };
  for (const [m, t] of [['light', l], ['dark', d]])
    for (const [k, a, b] of [['ink/bg', 'c-ink', 'c-bg'], ['muted/bg', 'c-muted', 'c-bg'], ['muted/surface', 'c-muted', 'c-surface'], ['on-accent/accent', 'c-on-accent', 'c-accent'],
      ['accent/surface', 'c-accent', 'c-surface'], ['accent/soft', 'c-accent', 'c-soft'], ['long/surface', 'c-long', 'c-surface'], ['short/surface', 'c-short', 'c-surface'],
      ['long/bg', 'c-long', 'c-bg'], ['short/bg', 'c-short', 'c-bg'], ['ink/soft', 'c-ink', 'c-soft'], ['muted/soft', 'c-muted', 'c-soft']])
      rows.push([`${c} ${m}`, k, cr(t[a], t[b])]);
}
for (const [n, k, v] of rows) console.log(`${v < 4.5 ? 'FAIL' : 'ok  '} ${v.toFixed(2).padStart(6)}  ${n.padEnd(14)} ${k}`);
console.log('pairs', rows.length, 'min', Math.min(...rows.map((r) => r[2])).toFixed(2), 'below 4.5:', rows.filter((r) => r[2] < 4.5).length);
if (rows.some((r) => r[2] < 4.5)) process.exitCode = 1;
