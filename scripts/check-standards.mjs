#!/usr/bin/env node
// Repository policy gate for ENGINEERING_STANDARDS.md. Fast (no network, no build), so it runs in the
// pre-commit hook, the Claude Code Stop hook and CI. Exit 0: clean. Exit 1: violations, listed one per line.
//
//   node scripts/check-standards.mjs          check the working tree
//   node scripts/check-standards.mjs --quiet  print nothing when clean
//
// When a defect class is found (ENGINEERING_STANDARDS.md section 6), add its check here.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const quiet = process.argv.includes('--quiet');
const problems = [];
const fail = (where, msg) => problems.push(`${where}: ${msg}`);
const read = (p) => readFileSync(join(root, p), 'utf8');
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const self = 'scripts/check-standards.mjs';

/** Files git would commit: tracked plus untracked-but-not-ignored. Falls back to a walk outside git. */
function projectFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
    return [...new Set(out.split('\0').filter(Boolean))].filter((f) => existsSync(join(root, f)));
  } catch {
    const skip = new Set(['node_modules', '.git', 'dist', '.results', 'screenshots', 'coverage']);
    const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
      skip.has(e.name) ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name).replaceAll('\\', '/')]);
    return walk('.').map((f) => f.replace(/^\.\//, ''));
  }
}

// ---------------------------------------------------------------- 1. the standards file itself
const DOC = 'ENGINEERING_STANDARDS.md';
const CODES = ['R', 'M', 'I', 'P', 'S', 'F', 'Q', 'V', 'K', 'E'];
const MAX_RULE = 50;
if (!existsSync(join(root, DOC))) {
  fail(DOC, 'missing; it is the source of every gate');
} else {
  const doc = read(DOC);
  const lines = doc.split(/\r?\n/);
  const version = doc.match(/^Version: (\d+\.\d+\.\d+) \(\d{4}-\d{2}-\d{2}\)$/m);
  if (!version) fail(DOC, 'needs a "Version: X.Y.Z (YYYY-MM-DD)" line');
  else if (!new RegExp(`^\\| ${version[1].replaceAll('.', '\\.')} \\|`, 'm').test(doc)) fail(DOC, `version ${version[1]} has no row in the version history`);

  let inRules = false;
  let section = null;
  const sections = new Map();
  const seen = new Map();
  lines.forEach((line, i) => {
    const at = `${DOC}:${i + 1}`;
    if (line.includes('<!-- rules:start -->')) inRules = true;
    if (line.includes('<!-- rules:end -->')) inRules = false;
    const head = line.match(/^### (4\.\d+ .+)$/);
    if (head) { section = head[1]; sections.set(section, new Set()); return; }
    if (/^## /.test(line)) section = null;
    if (!inRules) return;
    const rule = line.match(/^(?:- |\d+\. )(?:([A-Z]): )?(.+)$/);
    if (!rule) return;
    const [, code, text] = rule;
    if ([...text].length > MAX_RULE) fail(at, `rule is ${[...text].length} characters (max ${MAX_RULE}): "${text}"`);
    if (section && code) {
      if (!CODES.includes(code)) fail(at, `unknown code "${code}"`);
      sections.get(section).add(code);
    } else if (section && !code) fail(at, 'discipline rules need a code (R, M, I, P, S, F, Q, V, K or E)');
    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(key)) fail(at, `duplicate of line ${seen.get(key)}: "${text}"`);
    else seen.set(key, i + 1);
  });
  for (const [name, codes] of sections) {
    const missing = CODES.filter((c) => !codes.has(c));
    if (missing.length) fail(DOC, `"${name}" lacks ${missing.join(', ')}`);
  }
  if (sections.size === 0) fail(DOC, 'no discipline sections (### 4.x) found');
}

const files = projectFiles();
const text = (f) => { try { return statSync(join(root, f)).size > 2 << 20 ? '' : read(f); } catch { return ''; } };
const TEXT_EXT = /\.(ts|tsx|js|mjs|cjs|json|sql|md|toml|ya?ml|html|css|txt|sh|env|example)$|(^|\/)(\.env[^/]*|_headers|pre-commit|pre-push)$/;

// ---------------------------------------------------------------- 2. secrets and env files
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JSON Web Token (Supabase keys are JWTs)'],
  [/\bsb_secret_[A-Za-z0-9_-]{16,}/, 'Supabase secret key'],
  [/\b(sk|rk)_live_[A-Za-z0-9]{16,}/, 'live API secret key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/SERVICE_ROLE_KEY\s*[=:]\s*['"]?[A-Za-z0-9._-]{20,}/, 'service-role key value'],
  [/\bVITE_[A-Z0-9_]*(SERVICE_ROLE|SECRET)/, 'secret exposed through a VITE_ (browser) variable'],
];
// The production build's public Supabase connection (owner decision 2026-12-13). Only a JWT whose
// payload role is exactly "anon" is allowed, and only in this file; every other JWT still fails.
const PUBLIC_KEY_FILE = 'apps/web/vite.config.ts';
const jwtRole = (jwt) => {
  try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')).role ?? null; } catch { return null; }
};
for (const f of files) {
  const name = basename(f);
  if (/^\.env/.test(name) && name !== '.env.example') fail(f, 'env files must never be committed; keep them gitignored');
  if (f === self || !TEXT_EXT.test(f) || f.endsWith('package-lock.json')) continue;
  const body = text(f);
  for (const [re, what] of SECRET_PATTERNS) {
    for (const m of body.matchAll(new RegExp(re.source, 'g'))) {
      if (what.startsWith('JSON Web Token') && f === PUBLIC_KEY_FILE && jwtRole(m[0]) === 'anon') continue;
      fail(`${f}:${lineOf(body, m.index)}`, `possible ${what}`);
      break;
    }
  }
}

// ---------------------------------------------------------------- 3. owner constraints
for (const f of files) {
  if (/(^|\/)(Dockerfile[^/]*|docker-compose[^/]*|compose\.ya?ml|\.devcontainer\/.*)$/i.test(f)) fail(f, 'Docker is not used in this project (owner decision)');
}
const GATEWAYS = /^(stripe|@stripe\/.*|paymongo.*|@paypal\/.*|paypal-.*|xendit.*|braintree.*|@adyen\/.*|square|razorpay|dragonpay.*)$/;
for (const f of files.filter((p) => basename(p) === 'package.json' && !p.includes('node_modules'))) {
  const pkg = JSON.parse(text(f) || '{}');
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (GATEWAYS.test(dep)) fail(f, `payment gateway package "${dep}": payments are manual bank transfers only (ADR 0007)`);
  }
}

// ---------------------------------------------------------------- 4. migrations
const migDir = 'supabase/migrations';
const migrations = existsSync(join(root, migDir)) ? readdirSync(join(root, migDir)).filter((f) => f.endsWith('.sql')).sort() : [];
const stamps = new Map();
const tables = new Map();
const rls = new Set();
for (const m of migrations) {
  const path = `${migDir}/${m}`;
  const match = m.match(/^(\d{14})_[a-z0-9_]+\.sql$/);
  if (!match) fail(path, 'migration names must be YYYYMMDDHHMMSS_snake_case.sql');
  else if (stamps.has(match[1])) fail(path, `same timestamp as ${stamps.get(match[1])}`);
  else stamps.set(match[1], m);

  const sql = read(path);
  for (const t of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/gi)) {
    if (!tables.has(t[1])) tables.set(t[1], `${path}:${lineOf(sql, t.index)}`);
  }
  for (const r of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.(\w+)\s+enable\s+row\s+level\s+security/gi)) rls.add(r[1]);
  // A loop over pg_tables (see 20261206000200_access.sql) covers every public table created up to this file.
  if (/pg_tables\s+where\s+schemaname\s*=\s*'public'[\s\S]{0,200}enable\s+row\s+level\s+security/i.test(sql)) {
    for (const t of tables.keys()) rls.add(t);
  }

  // SECURITY DEFINER functions must pin search_path (Supabase linter 0011; PostgreSQL CREATE FUNCTION docs).
  const fnHead = /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\(/gi;
  for (const fn of sql.matchAll(fnHead)) {
    const start = fn.index;
    const body = sql.slice(start).match(/\bas\s+(\$[A-Za-z_]*\$)/i);
    if (!body) continue;
    const bodyStart = start + body.index;
    const close = sql.indexOf(body[1], bodyStart + body[0].length);
    const end = close < 0 ? sql.length : sql.indexOf(';', close);
    const header = sql.slice(start, bodyStart) + (close < 0 ? '' : sql.slice(close, end < 0 ? sql.length : end));
    if (/security\s+definer/i.test(header) && !/search_path/i.test(header)) {
      fail(`${path}:${lineOf(sql, start)}`, `SECURITY DEFINER function ${fn[1]} must set search_path`);
    }
  }
}
for (const [table, where] of tables) if (!rls.has(table)) fail(where, `public.${table} has no "enable row level security"`);

// ---------------------------------------------------------------- 5. frontend and tests
for (const f of files) {
  if (!/\.(ts|tsx|js|mjs|html)$/.test(f) || f === self) continue;
  const body = text(f);
  if (f.startsWith('apps/web/src/')) {
    const d = body.search(/dangerouslySetInnerHTML/);
    if (d >= 0) fail(`${f}:${lineOf(body, d)}`, 'dangerouslySetInnerHTML is prohibited (XSS)');
    const s = body.search(/service_role/);
    if (s >= 0) fail(`${f}:${lineOf(body, s)}`, 'service_role must never appear in browser code');
    const pop = body.search(/\bwindow\.(confirm|alert|prompt)\s*\(/);
    if (pop >= 0) fail(`${f}:${lineOf(body, pop)}`, 'native browser confirm/alert/prompt is prohibited; use ConfirmProvider or ToastProvider');
  }
  if (/(\.test|\.spec)\.(ts|tsx)$/.test(f) || f.includes('/tests/')) {
    const o = body.search(/\b(it|test|describe)\.only\(/);
    if (o >= 0) fail(`${f}:${lineOf(body, o)}`, '.only() would silently skip the rest of the suite');
  }
  if (f.endsWith('.html') && !f.includes('/dist/')) {
    for (const s of body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (!/\bsrc=/.test(s[1]) && s[2].trim()) fail(`${f}:${lineOf(body, s.index)}`, 'inline script breaks the CSP (script-src \'self\')');
    }
  }
}

// ---------------------------------------------------------------- report
if (problems.length) {
  console.error(`check-standards: ${problems.length} violation(s) of ENGINEERING_STANDARDS.md\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error('\nFix them, or if a rule is wrong, change the rule (section 6) with owner approval.');
  process.exit(1);
}
if (!quiet) console.log(`check-standards: OK (${files.length} files, ${migrations.length} migrations)`);
