import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { backupStamp, createPathMapper, encodeSegment, listAllObjects, reusableIndex, sha256File, verifyBackup } from './backup-lib.mjs';

describe('backupStamp', () => {
  it('is sortable and has no characters Windows rejects', () => {
    expect(backupStamp(new Date('2026-12-15T09:30:05.123Z'))).toBe('20261215-093005Z');
  });
});

describe('encodeSegment', () => {
  it('keeps ordinary names readable', () => {
    expect(encodeSegment('receipt-2026_12.png')).toBe('receipt-2026_12.png');
  });
  it('cannot climb out of the backup folder', () => {
    expect(encodeSegment('..')).toBe('%2E%2E');
    expect(encodeSegment('.')).toBe('%2E');
    expect(encodeSegment('a\\..\\b')).not.toMatch(/[\\/]/);
  });
  it('encodes characters and names Windows refuses', () => {
    for (const bad of ['a:b', 'a*b', 'a?b', 'a"b', 'a<b>', 'a|b']) expect(encodeSegment(bad)).not.toMatch(/[:*?"<>|]/);
    expect(encodeSegment('CON')).not.toMatch(/^con$/i);
    expect(encodeSegment('nul.txt').toLowerCase()).not.toBe('nul.txt');
    expect(encodeSegment('name.')).not.toMatch(/[. ]$/);
    expect(encodeSegment('name ')).not.toMatch(/[. ]$/);
  });
  it('keeps distinct names distinct, including a literal percent sign', () => {
    expect(encodeSegment('a%3Ab')).not.toBe(encodeSegment('a:b'));
    expect(encodeSegment('')).toBe('%empty%');
  });
});

describe('createPathMapper', () => {
  it('nests objects by bucket and folder', () => {
    expect(createPathMapper()('payment-receipts', 'user-1/order 2.jpg')).toBe('storage/payment-receipts/user-1/order%202.jpg');
  });
  it('separates names that differ only by case, since NTFS ignores case', () => {
    const map = createPathMapper();
    const a = map('b', 'A.png');
    const b = map('b', 'a.png');
    expect(a.toLowerCase()).not.toBe(b.toLowerCase());
  });
});

describe('listAllObjects', () => {
  it('pages through results and descends into folders', async () => {
    const tree = {
      '': [{ id: null, name: 'u1' }, { id: '1', name: 'root.png', metadata: { size: 3, eTag: '"e1"', mimetype: 'image/png' } }],
      'u1/': [{ id: '2', name: 'a.jpg', metadata: { size: 5, eTag: '"e2"', mimetype: 'image/jpeg' } }, { id: '3', name: 'b.jpg', metadata: { size: 6, eTag: '"e3"' } }],
    };
    const calls = [];
    const request = async (bucket, body) => {
      calls.push(body);
      return tree[body.prefix].slice(body.offset, body.offset + body.limit);
    };
    const objects = await listAllObjects(request, 'b', '', 1);
    expect(objects.map((o) => o.name).sort()).toEqual(['root.png', 'u1/a.jpg', 'u1/b.jpg']);
    expect(objects.find((o) => o.name === 'u1/a.jpg')).toMatchObject({ size: 5, eTag: '"e2"', contentType: 'image/jpeg' });
    expect(calls.filter((c) => c.prefix === 'u1/').length).toBe(3);
  });
});

describe('reusableIndex and verifyBackup', () => {
  let dir;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  async function makeBackup() {
    dir = mkdtempSync(join(tmpdir(), 'drienova-backup-'));
    mkdirSync(join(dir, 'storage', 'b'), { recursive: true });
    writeFileSync(join(dir, 'storage', 'b', 'x.png'), 'hello');
    const manifest = {
      complete: true,
      database: [],
      storage: { objects: [{ bucket: 'b', name: 'x.png', file: 'storage/b/x.png', bytes: 5, sha256: await sha256File(join(dir, 'storage', 'b', 'x.png')), eTag: '"e"', size: 5 }] },
    };
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
    return manifest;
  }

  it('reuses a file only when eTag and size match', async () => {
    const manifest = await makeBackup();
    const reuse = reusableIndex(manifest, dir);
    expect(reuse('b', { name: 'x.png', eTag: '"e"', size: 5 })).toBeTruthy();
    expect(reuse('b', { name: 'x.png', eTag: '"changed"', size: 5 })).toBeNull();
    expect(reuse('other', { name: 'x.png', eTag: '"e"', size: 5 })).toBeNull();
  });

  it('passes an intact backup and catches a changed or missing file', async () => {
    await makeBackup();
    expect((await verifyBackup(dir)).ok).toBe(true);
    writeFileSync(join(dir, 'storage', 'b', 'x.png'), 'HELLO');
    expect((await verifyBackup(dir)).problems).toEqual(['checksum differs: storage/b/x.png']);
    rmSync(join(dir, 'storage', 'b', 'x.png'));
    expect((await verifyBackup(dir)).problems).toEqual(['missing: storage/b/x.png']);
  });

  it('refuses a backup with no manifest or marked incomplete', async () => {
    const manifest = await makeBackup();
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, complete: false, warnings: ['database not included'] }));
    expect((await verifyBackup(dir)).problems).toEqual(['backup is incomplete: database not included']);
    rmSync(join(dir, 'manifest.json'));
    expect((await verifyBackup(dir)).ok).toBe(false);
  });
});
