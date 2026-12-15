// Pure helpers for scripts/backup.mjs (ADR 0011). No network or process side effects
// here except reading files, so they can be unit-tested in scripts/backup.test.mjs.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Folder name for one backup run, safe on Windows: 20261215-093000Z. */
export function backupStamp(date = new Date()) {
  return date.toISOString().replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '').replace('T', '-');
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * One storage-name segment as a safe Windows file name. Percent-encodes anything outside a
 * plain set (so "..", ":", "*" and "%" can never escape the folder or clash), plus device
 * names and a trailing dot or space. The manifest keeps the original name for restores.
 */
export function encodeSegment(segment) {
  if (segment === '') return '%empty%';
  let out = encodeURIComponent(segment).replace(/[*!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  if (out === '.' || out === '..') out = out.replaceAll('.', '%2E');
  if (WINDOWS_RESERVED.test(out)) out = `%${out.charCodeAt(0).toString(16).toUpperCase()}${out.slice(1)}`;
  if (/[. ]$/.test(out)) out = `${out.slice(0, -1)}%${out.charCodeAt(out.length - 1).toString(16).toUpperCase()}`;
  return out;
}

/**
 * Maps storage objects to relative file paths under the backup folder. NTFS ignores case,
 * so "A.png" and "a.png" would collide; later ones get a ".dupN" suffix.
 */
export function createPathMapper() {
  const used = new Set();
  return (bucket, name) => {
    const base = ['storage', encodeSegment(bucket), ...name.split('/').map(encodeSegment)].join('/');
    let path = base;
    for (let n = 2; used.has(path.toLowerCase()); n += 1) path = `${base}.dup${n}`;
    used.add(path.toLowerCase());
    return path;
  };
}

/**
 * Lists every object in a bucket, descending into folders. `request(bucket, body)` posts to
 * /storage/v1/object/list/<bucket> and returns the parsed array. Folders come back with id null.
 */
export async function listAllObjects(request, bucket, prefix = '', pageSize = 1000) {
  const objects = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await request(bucket, { prefix, limit: pageSize, offset, sortBy: { column: 'name', order: 'asc' } });
    for (const entry of page) {
      const name = `${prefix}${entry.name}`;
      if (entry.id === null) objects.push(...(await listAllObjects(request, bucket, `${name}/`, pageSize)));
      else objects.push({ name, size: entry.metadata?.size ?? null, eTag: entry.metadata?.eTag ?? null, contentType: entry.metadata?.mimetype ?? null });
    }
    if (page.length < pageSize) return objects;
  }
}

/** Objects in an earlier backup that can be linked instead of downloaded again (same eTag and size). */
export function reusableIndex(previousManifest, previousDir) {
  const index = new Map();
  for (const o of previousManifest?.storage?.objects ?? []) {
    if (o.eTag && o.size !== null) index.set(`${o.bucket}\n${o.name}`, { ...o, absolute: join(previousDir, o.file) });
  }
  return (bucket, object) => {
    const hit = index.get(`${bucket}\n${object.name}`);
    return hit && hit.eTag === object.eTag && hit.size === object.size && existsSync(hit.absolute) ? hit : null;
  };
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path).on('data', (c) => hash.update(c)).on('error', reject).on('end', () => resolve(hash.digest('hex')));
  });
}

/** Every file a manifest lists, with the size and checksum it should have. */
export function manifestFiles(manifest) {
  return [...(manifest.database ?? []), ...(manifest.storage?.objects ?? [])];
}

/** Rechecks a finished backup folder against its manifest. Returns the problems found. */
export async function verifyBackup(dir) {
  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) return { ok: false, checked: 0, problems: ['manifest.json is missing: the backup did not finish'] };
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const problems = [];
  let checked = 0;
  for (const f of manifestFiles(manifest)) {
    const path = join(dir, f.file);
    if (!existsSync(path)) { problems.push(`missing: ${f.file}`); continue; }
    if (statSync(path).size !== f.bytes) { problems.push(`size differs: ${f.file}`); continue; }
    if ((await sha256File(path)) !== f.sha256) { problems.push(`checksum differs: ${f.file}`); continue; }
    checked += 1;
  }
  if (!manifest.complete) problems.push(`backup is incomplete: ${(manifest.warnings ?? []).join('; ') || 'see manifest.json'}`);
  return { ok: problems.length === 0, checked, problems, manifest };
}
