#!/usr/bin/env node
// Local backups of the hosted Supabase project into data/backups/ (ADR 0011, option A).
// It only reads from Supabase; restore-storage writes only to the target you name, and only with --apply.
//
//   npm run backup                                   database dumps + every storage bucket
//   npm run backup -- --storage-only | --db-only
//   npm run backup:verify [-- data/backups/<stamp>]  recheck sizes and SHA-256 (default: newest)
//   node scripts/backup.mjs restore-storage data/backups/<stamp> [--apply] [--same-project]
//
// Settings come from data/backup.env (git-ignored) or the environment; see data/README.md.
// Secrets are never printed. The database password goes to pg_dump through PGPASSWORD, not argv.
import { spawnSync } from 'node:child_process';
import { copyFileSync, createWriteStream, existsSync, linkSync, mkdirSync, openAsBlob, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { backupStamp, createPathMapper, listAllObjects, reusableIndex, sha256File, verifyBackup } from './backup-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'data');
const backupsDir = join(dataDir, 'backups');
const envFile = join(dataDir, 'backup.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const [command = 'create', ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const positional = rest.filter((a) => !a.startsWith('--'));

const die = (message) => { console.error(`backup: ${message}`); process.exit(1); };
const need = (name) => process.env[name]?.trim() || die(`${name} is not set. Put it in data/backup.env (see data/README.md).`);

function headers(key, extra = {}) {
  // New sb_secret_ keys are not JWTs: the gateway reads them from apikey alone.
  return { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), ...extra };
}
const objectUrl = (base, bucket, name) => `${base}/storage/v1/object/${encodeURIComponent(bucket)}/${name.split('/').map(encodeURIComponent).join('/')}`;

async function storageJson(base, key, path, init = {}) {
  const res = await fetch(`${base}/storage/v1/${path}`, { ...init, headers: headers(key, { 'Content-Type': 'application/json', ...init.headers }) });
  if (!res.ok) throw new Error(`storage ${path} returned HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

function finishedBackups() {
  if (!existsSync(backupsDir)) return [];
  return readdirSync(backupsDir).filter((d) => /^\d{8}-\d{6}Z$/.test(d) && existsSync(join(backupsDir, d, 'manifest.json'))).sort();
}

// ------------------------------------------------------------------ database
function findPgTool(tool) {
  const exe = process.platform === 'win32' ? `${tool}.exe` : tool;
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(join(process.env.PG_BIN, exe));
  candidates.push(tool);
  const programFiles = 'C:/Program Files/PostgreSQL';
  if (process.platform === 'win32' && existsSync(programFiles)) {
    for (const v of readdirSync(programFiles).sort((a, b) => Number(b) - Number(a))) candidates.push(join(programFiles, v, 'bin', exe));
  }
  // The no-admin portable install described in data/README.md.
  if (process.env.LOCALAPPDATA) candidates.push(join(process.env.LOCALAPPDATA, 'Programs', 'pgsql17', 'pgsql', 'bin', exe));
  for (const c of candidates) {
    const r = spawnSync(c, ['--version'], { encoding: 'utf8' });
    if (r.status === 0) return { path: c, version: r.stdout.trim() };
  }
  return null;
}

function dumpDatabase(dir, warnings) {
  const pgDump = findPgTool('pg_dump');
  if (!pgDump) {
    warnings.push('database not included: pg_dump was not found (install the PostgreSQL 17 client tools or set PG_BIN)');
    return [];
  }
  const url = new URL(need('SUPABASE_DB_URL'));
  const password = decodeURIComponent(url.password);
  url.password = '';
  const env = { ...process.env, PGPASSWORD: password };
  // App schemas with their structure, plus member accounts (auth) as data only:
  // a restore target gets its auth structure from Supabase itself.
  const dumps = [
    { file: 'database/app.dump', args: ['--schema=public', '--schema=private'] },
    { file: 'database/auth-data.dump', args: ['--schema=auth', '--data-only'] },
  ];
  mkdirSync(join(dir, 'database'), { recursive: true });
  const done = [];
  for (const d of dumps) {
    console.log(`  pg_dump → ${d.file}`);
    const r = spawnSync(pgDump.path, [`--dbname=${url}`, ...d.args, '--no-owner', '--no-privileges', '-Fc', '-f', join(dir, d.file)], { env, encoding: 'utf8' });
    if (r.status !== 0) { warnings.push(`${d.file} failed: ${(r.stderr || r.error?.message || '').trim().slice(0, 300)}`); continue; }
    done.push({ file: d.file, tool: pgDump.version });
  }
  return done;
}

// ------------------------------------------------------------------ storage
async function downloadStorage(dir, warnings) {
  const base = need('SUPABASE_URL').replace(/\/+$/, '');
  const key = need('SUPABASE_SERVICE_ROLE_KEY');
  const previous = finishedBackups().at(-1);
  const reuse = previous
    ? reusableIndex(JSON.parse(readFileSync(join(backupsDir, previous, 'manifest.json'), 'utf8')), join(backupsDir, previous))
    : () => null;
  const toPath = createPathMapper();
  const buckets = await storageJson(base, key, 'bucket');
  const objects = [];
  const summary = [];
  for (const bucket of buckets) {
    const list = await listAllObjects((b, body) => storageJson(base, key, `object/list/${encodeURIComponent(b)}`, { method: 'POST', body: JSON.stringify(body) }), bucket.id);
    let downloaded = 0;
    let linked = 0;
    for (const o of list) {
      const file = toPath(bucket.id, o.name);
      const target = join(dir, file);
      mkdirSync(dirname(target), { recursive: true });
      const hit = reuse(bucket.id, o);
      try {
        if (hit) {
          try { linkSync(hit.absolute, target); } catch { copyFileSync(hit.absolute, target); }
          linked += 1;
        } else {
          const res = await fetch(objectUrl(base, bucket.id, o.name), { headers: headers(key) });
          if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
          await pipeline(Readable.fromWeb(res.body), createWriteStream(`${target}.part`));
          renameSync(`${target}.part`, target);
          downloaded += 1;
        }
        objects.push({ bucket: bucket.id, name: o.name, file, bytes: statSync(target).size, sha256: await sha256File(target), eTag: o.eTag, size: o.size, contentType: o.contentType });
      } catch (e) {
        warnings.push(`${bucket.id}/${o.name}: ${e.message}`);
      }
    }
    summary.push({ id: bucket.id, public: bucket.public, objects: list.length });
    console.log(`  ${bucket.id}: ${list.length} objects (${downloaded} downloaded, ${linked} unchanged since ${previous ?? '-'})`);
  }
  return { buckets: summary, objects };
}

// ------------------------------------------------------------------ commands
async function create() {
  const dbOnly = flags.has('--db-only');
  const storageOnly = flags.has('--storage-only');
  const stamp = backupStamp();
  const partial = join(backupsDir, `${stamp}.partial`);
  mkdirSync(partial, { recursive: true });
  console.log(`Backing up into data/backups/${stamp}`);
  const warnings = [];
  const database = [];
  if (!storageOnly) {
    for (const d of dumpDatabase(partial, warnings)) {
      const path = join(partial, d.file);
      database.push({ ...d, bytes: statSync(path).size, sha256: await sha256File(path) });
    }
  }
  const storage = dbOnly ? null : await downloadStorage(partial, warnings);
  const sourceUrl = process.env.SUPABASE_URL?.trim() || process.env.SUPABASE_DB_URL?.trim();
  const manifest = {
    format: 1,
    createdAt: new Date().toISOString(),
    source: { host: sourceUrl ? new URL(sourceUrl).hostname.split('.')[0] : null },
    scope: dbOnly ? 'database' : storageOnly ? 'storage' : 'full',
    complete: warnings.length === 0 && (storageOnly || database.length === 2),
    warnings,
    database,
    storage,
  };
  writeFileSync(join(partial, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const final = join(backupsDir, stamp);
  renameSync(partial, final);
  const check = await verifyBackup(final);
  console.log(`\n${check.checked} files written and verified in data/backups/${stamp}`);
  for (const p of check.problems) console.error(`  ! ${p}`);
  console.log(check.ok ? 'Backup complete. Copy this folder to a second location (external drive or private cloud).' : 'Backup NOT complete; see the lines above.');
  process.exitCode = check.ok ? 0 : 2;
}

async function verify() {
  const dir = positional[0] ? resolve(positional[0]) : (finishedBackups().at(-1) && join(backupsDir, finishedBackups().at(-1)));
  if (!dir) die('no finished backup in data/backups');
  const check = await verifyBackup(dir);
  console.log(`${dir}: ${check.checked} files match their checksums`);
  for (const p of check.problems) console.error(`  ! ${p}`);
  const pgRestore = check.manifest?.database?.length ? findPgTool('pg_restore') : null;
  for (const d of pgRestore ? check.manifest.database : []) {
    const r = spawnSync(pgRestore.path, ['--list', join(dir, d.file)], { encoding: 'utf8' });
    console.log(`  ${d.file}: ${r.status === 0 ? `readable, ${r.stdout.split('\n').filter((l) => l && !l.startsWith(';')).length} entries` : 'NOT readable by pg_restore'}`);
    if (r.status !== 0) check.ok = false;
  }
  process.exitCode = check.ok ? 0 : 2;
}

async function restoreStorage() {
  const dir = positional[0] ? resolve(positional[0]) : die('name the backup folder: restore-storage data/backups/<stamp>');
  const check = await verifyBackup(dir);
  if (!check.manifest?.storage) die('this backup has no storage files');
  if (check.problems.some((p) => !p.startsWith('backup is incomplete'))) die(`backup failed verification:\n  ${check.problems.join('\n  ')}`);
  const base = need('RESTORE_SUPABASE_URL').replace(/\/+$/, '');
  const key = need('RESTORE_SERVICE_ROLE_KEY');
  const targetHost = new URL(base).hostname.split('.')[0];
  if (targetHost === check.manifest.source.host && !flags.has('--same-project')) {
    die(`the target is the project this backup came from (${targetHost}). Add --same-project to put back missing files there; existing files are never overwritten.`);
  }
  const apply = flags.has('--apply');
  const targetBuckets = new Set((await storageJson(base, key, 'bucket')).map((b) => b.id));
  const counts = { uploaded: 0, exists: 0, noBucket: 0, failed: 0 };
  for (const o of check.manifest.storage.objects) {
    if (!targetBuckets.has(o.bucket)) { counts.noBucket += 1; continue; }
    if (!apply) continue;
    const res = await fetch(objectUrl(base, o.bucket, o.name), {
      method: 'POST',
      headers: headers(key, { 'Content-Type': o.contentType || 'application/octet-stream', 'x-upsert': 'false' }),
      body: await openAsBlob(join(dir, o.file)),
    });
    if (res.ok) counts.uploaded += 1;
    else if (res.status === 409 || /exists|duplicate/i.test(await res.text())) counts.exists += 1;
    else { counts.failed += 1; console.error(`  ! ${o.bucket}/${o.name}: HTTP ${res.status}`); }
  }
  const total = check.manifest.storage.objects.length;
  if (!apply) {
    console.log(`Dry run: ${total - counts.noBucket} of ${total} files would be uploaded to ${targetHost} if missing there; ${counts.noBucket} skipped because their bucket does not exist (run the migrations first). Add --apply to upload.`);
  } else {
    console.log(`Uploaded ${counts.uploaded}, already present ${counts.exists}, bucket missing ${counts.noBucket}, failed ${counts.failed}.`);
  }
  process.exitCode = counts.failed ? 2 : 0;
}

const commands = { create, verify, 'restore-storage': restoreStorage };
if (!commands[command]) die(`unknown command "${command}" (use create, verify or restore-storage)`);
await commands[command]().catch((e) => { console.error(`backup: ${e.message}`); process.exitCode = 1; });
