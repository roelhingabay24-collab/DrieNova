#!/usr/bin/env node
// After a production deploy: `npm run smoke -- https://your-site.pages.dev`
// Checks the live site, not the source: page served, security headers present, every referenced asset loads,
// and the build is not running on the sample (demo) backend. Read-only; sends no credentials.
const base = process.argv[2];
if (!base || !/^https?:\/\//.test(base)) {
  console.error('Usage: npm run smoke -- <site URL>');
  process.exit(2);
}
const problems = [];
const ok = [];
const check = (pass, label) => (pass ? ok : problems).push(label);

const res = await fetch(base, { redirect: 'follow' });
const html = await res.text();
check(res.ok, `GET / -> ${res.status}`);
const h = (n) => res.headers.get(n) ?? '';
check(/script-src 'self'/.test(h('content-security-policy')), "Content-Security-Policy with script-src 'self'");
check(!/YOUR-PROJECT-REF/.test(h('content-security-policy')), 'CSP names the real Supabase project (no YOUR-PROJECT-REF placeholder)');
check(/max-age=\d+/.test(h('strict-transport-security')) || base.startsWith('http://'), 'Strict-Transport-Security');
check(/deny|sameorigin/i.test(h('x-frame-options')) || /frame-ancestors/.test(h('content-security-policy')), 'frame protection');
check(/nosniff/i.test(h('x-content-type-options')), 'X-Content-Type-Options: nosniff');
check(!/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(html), 'no inline scripts');

const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|svg))"/g)].map((m) => new URL(m[1], base).href);
for (const url of assets) {
  const a = await fetch(url);
  check(a.ok, `${new URL(url).pathname} -> ${a.status}`);
  if (url.endsWith('.js') && a.ok && (await a.text()).includes('demo.drienova.invalid')) {
    problems.push(`${new URL(url).pathname} contains the demo backend; was VITE_DEMO_MODE set by mistake?`);
  }
}
check(await fetch(new URL('/login', base)).then((r) => r.ok), 'SPA route /login served');

for (const line of ok) console.log(`ok    ${line}`);
for (const line of problems) console.error(`FAIL  ${line}`);
console.log(problems.length ? `\nsmoke: ${problems.length} failure(s)` : `\nsmoke: OK (${ok.length} checks)`);
process.exit(problems.length ? 1 : 0);
