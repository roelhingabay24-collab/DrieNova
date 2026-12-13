import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { parseArgs, runSmoke } from './smoke.mjs';

const site = 'http://site.test/path';
const backend = 'http://backend.test';
const siteHeaders = { 'content-security-policy': "script-src 'self'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff' };
const cors = { 'access-control-allow-origin': 'http://site.test', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', vary: 'Origin' };
function fixture(overrides = {}) {
  const calls = [];
  const fetchImpl = async (input, options) => {
    const url = new URL(input);
    calls.push({ url, options });
    if (url.host === 'site.test') {
      if (overrides.site) return overrides.site(url, options);
      return new Response('<script src="/asset.js"></script>', { headers: siteHeaders });
    }
    return overrides.function ? overrides.function(url, options) : new Response(null, { status: 204, headers: cors });
  };
  return { calls, fetchImpl };
}
const run = (f, full = true) => runSmoke(parseArgs(full ? [site, '--supabase-url', backend] : [site]), { fetchImpl: f.fetchImpl, timeoutMs: 15 });
const failures = (result) => result.checks.filter((c) => !c.pass);

describe('release smoke', () => {
  it('preserves site-only checks without touching functions', async () => {
    const f = fixture();
    expect((await run(f, false)).exitCode).toBe(0);
    expect(f.calls.map((c) => c.url.pathname)).toEqual(['/path', '/asset.js', '/login']);
  });
  it('checks both exact credential-free preflights', async () => {
    const f = fixture();
    expect((await run(f)).exitCode).toBe(0);
    const calls = f.calls.filter((c) => c.url.host === 'backend.test');
    expect(calls.map((c) => c.url.pathname)).toEqual(['/functions/v1/get-signed-media', '/functions/v1/activate-account']);
    for (const { options } of calls) {
      expect(options).toMatchObject({ method: 'OPTIONS', redirect: 'error', headers: { Origin: 'http://site.test', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info' } });
      expect(options.body).toBeUndefined();
      expect(Object.keys(options.headers)).toHaveLength(3);
      expect(options.credentials).toBeUndefined();
    }
  });
  it('fails malformed asset references safely and continues all independent checks', async () => {
    const malformed = '//[invalid]/private-asset.js';
    const f = fixture({ site: () => new Response(`<script src="${malformed}"></script><script src="/asset.js"></script>`, { headers: siteHeaders }) });
    const result = await run(f);
    expect(result.exitCode).toBe(1);
    expect(failures(result).map((c) => c.label)).toEqual(['HTML asset reference is invalid']);
    expect(f.calls.map((c) => c.url.pathname)).toEqual(['/path', '/asset.js', '/login', '/functions/v1/get-signed-media', '/functions/v1/activate-account']);
    expect(JSON.stringify(result)).not.toContain(malformed);
    expect(JSON.stringify(result)).not.toMatch(/TypeError|Invalid URL/);
    expect(result.checks.filter((c) => c.pass && c.label.includes(': OPTIONS -> 204'))).toHaveLength(2);
  });
  it.each(['get-signed-media', 'activate-account'])('reports missing %s and still checks its peer', async (name) => {
    const f = fixture({ function: (url) => new Response(null, { status: url.pathname.endsWith(name) ? 404 : 204, headers: cors }) });
    const result = await run(f);
    expect(failures(result).map((c) => c.label)).toEqual([`${name}: OPTIONS -> 404 (expected 204)`]);
    expect(f.calls.filter((c) => c.url.host === 'backend.test')).toHaveLength(2);
  });
  const invalidCors = [
    ['access-control-allow-origin', null], ['access-control-allow-origin', '*'], ['access-control-allow-origin', 'https://other.test'],
    ['access-control-allow-methods', 'POST'], ['access-control-allow-methods', 'OPTIONS'], ['vary', 'Accept-Encoding'],
    ...['authorization', 'apikey', 'content-type', 'x-client-info'].map((missing) => ['access-control-allow-headers', cors['access-control-allow-headers'].split(', ').filter((h) => h !== missing).join(', ')]),
  ];
  it.each(invalidCors)('rejects invalid CORS %s=%s', async (key, value) => {
    const headers = new Headers(cors);
    if (value === null) headers.delete(key); else headers.set(key, value);
    expect((await run(fixture({ function: () => new Response(null, { status: 204, headers }) }))).exitCode).toBe(1);
  });
  it('accepts mixed case tokens, whitespace and extra tokens', async () => {
    const headers = { ...cors, vary: 'Accept-Encoding, oRiGiN', 'access-control-allow-methods': ' GET , post, options ', 'access-control-allow-headers': ' AUTHORIZATION , APIKEY, CONTENT-TYPE, X-CLIENT-INFO, extra' };
    expect((await run(fixture({ function: () => new Response(null, { status: 204, headers }) }))).exitCode).toBe(0);
  });
  it.each(['reject', 'timeout'])('continues independent function checks after %s', async (mode) => {
    const f = fixture({ function: (url) => {
      if (url.pathname.endsWith('get-signed-media')) return mode === 'reject' ? Promise.reject(new Error('private detail')) : new Promise(() => {});
      return new Response(null, { status: 204, headers: cors });
    } });
    const result = await run(f);
    expect(failures(result)).toHaveLength(1);
    expect(failures(result)[0].label).toContain('get-signed-media');
    expect(result.checks.some((c) => c.pass && c.label.startsWith('activate-account'))).toBe(true);
  });
  it.each(['reject', 'timeout'])('bounds failed page body reads: %s', async (mode) => {
    const f = fixture({ site: (url) => url.pathname === '/path' ? { text: () => mode === 'reject' ? Promise.reject(new Error('body')) : new Promise(() => {}) } : new Response('') });
    const result = await run(f);
    expect(failures(result)).toHaveLength(1);
    expect(f.calls.some((c) => c.url.pathname === '/asset.js')).toBe(false);
    expect(f.calls.filter((c) => c.url.host === 'backend.test')).toHaveLength(2);
  });
  it.each(['headers', 'inline', 'asset', 'login'])('retains site failure: %s', async (mode) => {
    const f = fixture({ site: (url) => new Response(mode === 'inline' ? '<script>bad()</script>' : '<script src="/asset.js"></script>', { status: (mode === 'asset' && url.pathname === '/asset.js') || (mode === 'login' && url.pathname === '/login') ? 404 : 200, headers: mode === 'headers' ? {} : siteHeaders }) });
    expect((await run(f, false)).exitCode).toBe(1);
  });
  it('reports cross-origin site redirects', async () => {
    const f = fixture({ site: () => ({ ok: true, status: 200, url: 'https://other.test', headers: new Headers(siteHeaders), text: async () => '' }) });
    expect(failures(await run(f))[0].label).toContain('canonical site URL');
  });
});

describe('CLI validation', () => {
  const invalid = [[], [site, '--unknown', backend], [site, '--supabase-url'], [site, '--supabase-url', backend, '--supabase-url', backend], ['file:///local'], ['http://user:pass@site.test'], ['invalid'], [site, '--supabase-url', `${backend}/path`], [site, '--supabase-url', `${backend}?query=yes`], [site, '--supabase-url', `${backend}#fragment`], [site, '--supabase-url', 'ftp://backend.test'], [site, '--supabase-url', 'http://user@backend.test']];
  it.each(invalid.map((args) => [JSON.stringify(args), args]))('rejects %s before I/O', (_, args) => expect(() => parseArgs(args)).toThrow());
  it('accepts origin trailing slashes and site paths', () => expect(parseArgs([site, '--supabase-url', `${backend}/`]).supabase.origin).toBe(backend));
});

function cli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/smoke.mjs', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}
it('runs native CLI exits 0/1/2 and refuses function redirects', async () => {
  let redirectTargetHits = 0;
  let missing = false;
  let malformed = false;
  const server = createServer((req, res) => {
    if (req.url === '/same-origin-redirect') { res.writeHead(302, { location: '/' }); res.end(); return; }
    if (req.url === '/redirect-target') redirectTargetHits++;
    if (req.method === 'OPTIONS') {
      if (missing) { res.writeHead(302, { location: '/redirect-target' }); res.end(); return; }
      res.writeHead(204, { ...cors, 'access-control-allow-origin': `http://127.0.0.1:${server.address().port}` });
    } else res.writeHead(200, siteHeaders);
    res.end(malformed && req.method !== 'OPTIONS' ? '<script src="//[invalid]/private-asset.js"></script>' : '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    expect((await cli([origin])).code).toBe(0);
    expect((await cli([`${origin}/same-origin-redirect`])).code).toBe(0);
    expect((await cli([origin, '--supabase-url', origin])).code).toBe(0);
    malformed = true;
    const badAsset = await cli([origin, '--supabase-url', origin]);
    expect(badAsset.code).toBe(1);
    expect(badAsset.output).toContain('FAIL  HTML asset reference is invalid');
    expect(badAsset.output).toContain('ok    SPA route /login served');
    expect(badAsset.output).toContain('get-signed-media: OPTIONS -> 204');
    expect(badAsset.output).toContain('activate-account: OPTIONS -> 204');
    expect(badAsset.output).not.toMatch(/private-asset|\[invalid\]|TypeError|Invalid URL/);
    malformed = false;
    missing = true;
    const failed = await cli([origin, '--supabase-url', origin]);
    expect(failed.code).toBe(1);
    expect(failed.output).toContain('get-signed-media: OPTIONS failed');
    expect(failed.output).toContain('activate-account: OPTIONS failed');
    expect(redirectTargetHits).toBe(0);
    expect((await cli([])).code).toBe(2);
  } finally { await new Promise((resolve) => server.close(resolve)); }
  // Starts five Node processes in sequence. Under the full parallel suite (PGlite on every core)
  // that exceeded the 5 s default, so it gets the same 60 s budget as the db project.
}, 60_000);

it('releases unused native asset and login GET streams after checking their headers', async () => {
  const closed = new Set();
  const naturallyEnded = new Set();
  const server = createServer((req, res) => {
    res.writeHead(200, siteHeaders);
    if (req.url === '/') { res.end('<script src="/asset.js"></script>'); return; }
    res.write('streaming fixture\n');
    const interval = setInterval(() => res.write('more data\n'), 50);
    const end = setTimeout(() => { naturallyEnded.add(req.url); res.end(); }, 3000);
    res.on('close', () => {
      closed.add(req.url);
      clearInterval(interval);
      clearTimeout(end);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await cli([`http://127.0.0.1:${server.address().port}`]);
    expect(result.code).toBe(0);
    expect(result.output).toContain('OK (10 checks)');
    expect([...closed].sort()).toEqual(['/asset.js', '/login']);
    expect(naturallyEnded.size).toBe(0);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
