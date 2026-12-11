#!/usr/bin/env node
// Read-only release checks. No keys, credentials or business requests are sent.
import { pathToFileURL } from 'node:url';

export function parseArgs(args) {
  if (args.length !== 1 && (args.length !== 3 || args[1] !== '--supabase-url')) throw new Error('arguments');
  const parse = (value) => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('URL');
    return url;
  };
  const site = parse(args[0]);
  const supabase = args.length === 3 ? parse(args[2]) : null;
  if (supabase && (supabase.pathname !== '/' || supabase.search || supabase.hash)) throw new Error('Supabase origin');
  return { site, supabase };
}

const tokens = (value) => (value ?? '').toLowerCase().split(',').map((token) => token.trim());
const includes = (value, required) => required.every((token) => tokens(value).includes(token));
const requestHeaders = ['authorization', 'apikey', 'content-type', 'x-client-info'];

export async function runSmoke({ site, supabase }, { fetchImpl = fetch, timeoutMs = 10_000 } = {}) {
  const checks = [];
  const check = (pass, label) => checks.push({ pass: Boolean(pass), label });
  // Keep the timeout active through body reads, including injected fetch implementations.
  async function request(url, options = {}, readBody = false) {
    const controller = new AbortController();
    let timer;
    try {
      return await Promise.race([
        (async () => {
          const response = await fetchImpl(url, { ...options, signal: controller.signal });
          return { response, html: readBody ? await response.text() : null };
        })(),
        new Promise((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      // Header-only checks must release unused response bodies and their sockets.
      controller.abort();
    }
  }
  let page;
  try {
    page = await request(site.href, { redirect: 'follow' }, true);
    const { response: res, html } = page;
    check(res.ok, `GET / -> ${res.status}`);
    check(!res.url || new URL(res.url).origin === site.origin, 'site redirect stays on supplied browser origin (use canonical site URL)');
    const h = (name) => res.headers.get(name) ?? '';
    check(/script-src 'self'/.test(h('content-security-policy')), "Content-Security-Policy with script-src 'self'");
    check(!/YOUR-PROJECT-REF/.test(h('content-security-policy')), 'CSP names the real Supabase project (no YOUR-PROJECT-REF placeholder)');
    check(/max-age=\d+/.test(h('strict-transport-security')) || site.protocol === 'http:', 'Strict-Transport-Security');
    check(/deny|sameorigin/i.test(h('x-frame-options')) || /frame-ancestors/.test(h('content-security-policy')), 'frame protection');
    check(/nosniff/i.test(h('x-content-type-options')), 'X-Content-Type-Options: nosniff');
    check(!/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(html), 'no inline scripts');
  } catch { check(false, 'GET / failed (network, timeout or unreadable body)'); }
  if (page) {
    for (const [, reference] of page.html.matchAll(/(?:src|href)="(\/[^\"]+\.(?:js|css|svg))"/g)) {
      let url;
      try { url = new URL(reference, site); }
      catch { check(false, 'HTML asset reference is invalid'); continue; }
      try {
        const { response } = await request(url);
        check(response.ok, `${url.pathname} -> ${response.status}`);
      } catch { check(false, `${url.pathname} failed (network or timeout)`); }
    }
  }
  try {
    const { response } = await request(new URL('/login', site));
    check(response.ok, 'SPA route /login served');
  } catch { check(false, 'SPA route /login failed (network or timeout)'); }
  if (supabase) {
    for (const name of ['get-signed-media', 'activate-account']) {
      try {
        const { response } = await request(new URL(`/functions/v1/${name}`, supabase), {
          method: 'OPTIONS', redirect: 'error',
          headers: {
            Origin: site.origin,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': requestHeaders.join(', '),
          },
        });
        const h = (header) => response.headers.get(header);
        check(response.status === 204, `${name}: OPTIONS -> ${response.status} (expected 204)`);
        check(h('access-control-allow-origin') === site.origin, `${name}: exact allowed origin`);
        check(includes(h('access-control-allow-methods'), ['post', 'options']), `${name}: POST and OPTIONS allowed`);
        check(includes(h('access-control-allow-headers'), requestHeaders), `${name}: all browser request headers allowed`);
        check(includes(h('vary'), ['origin']), `${name}: Vary includes Origin`);
      } catch { check(false, `${name}: OPTIONS failed (network, timeout or redirect)`); }
    }
  }
  return { checks, scope: supabase ? 'site + both function preflights' : 'site only', exitCode: checks.every((entry) => entry.pass) ? 0 : 1 };
}

async function main() {
  let options;
  try { options = parseArgs(process.argv.slice(2)); }
  catch {
    console.error('Usage: npm run smoke -- <site URL> [--supabase-url <Supabase origin>]');
    process.exitCode = 2;
    return;
  }
  const result = await runSmoke(options);
  for (const { pass, label } of result.checks) (pass ? console.log : console.error)(`${pass ? 'ok    ' : 'FAIL  '}${label}`);
  const failed = result.checks.filter((entry) => !entry.pass).length;
  console.log(`\nsmoke (${result.scope}): ${failed ? `${failed} failure(s)` : `OK (${result.checks.length} checks)`}`);
  process.exitCode = result.exitCode;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
