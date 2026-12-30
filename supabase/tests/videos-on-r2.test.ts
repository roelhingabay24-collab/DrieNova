import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Actor, type Db } from './harness';

// SYNTHETIC TEST DATA: fake members and file names.
let db: Db;
let cat: Awaited<ReturnType<typeof seedCatalog>>;
let buyer: string;
let admin: string;
const GB = 1_000_000_000;
const staff = (aal: 'aal1' | 'aal2' = 'aal2'): Actor => ({ role: 'authenticated', uid: admin, aal });
const member = (): Actor => ({ role: 'authenticated', uid: buyer });
const service: Actor = { role: 'service_role' };
const anon: Actor = { role: 'anon' };

const run = async <T>(actor: Actor, sql: string, args: unknown[] = []) => (await as(db, actor, (tx) => tx.query<T>(sql, args))).rows;
const reserve = (path: string, size = 1000, actor = staff()) => run(actor, 'select public.admin_reserve_r2_file($1,$2)', [path, size]);
const turn = (on: boolean) => run(staff(), `update public.settings set value = $1::jsonb where key = 'videos_on_r2'`, [String(on)]);
const media = (actor: Actor, kind: string, id: string) => run<{ bucket: string; object_path: string }>(actor, 'select * from public.authorize_media($1,$2)', [kind, id]);
const deletable = async (path: string) => (await run<{ v: boolean }>(staff(), 'select public.admin_r2_deletable($1) as v', [path]))[0]!.v;
const unused = async () => (await run<{ v: string }>(service, 'select public.unused_r2_files() as v')).map((r) => r.v);
const libraryVideo = async (path: string) =>
  (await run<{ id: string }>(staff(), `insert into public.videos (title, category, bucket, object_path, access, publish_at, created_by) values ('On R2', 'tutorial', 'r2', $1, 'all_members', now(), $2) returning id`, [path, admin]))[0]!.id;

let copy: File | Blob;
beforeAll(async () => {
  db = await createDb();
  cat = await seedCatalog(db);
  buyer = await createUser(db, 'buyer@example.test');
  admin = await createUser(db, 'admin@example.test');
  await makeAdmin(db, admin);
  await db.query(`insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1,$2,$3,'test grant')`, [buyer, cat.courseId, admin]);
  copy = await db.dumpDataDir('none');
  await db.close();
}, 180_000);
beforeEach(async () => { db = await PGlite.create({ loadDataDir: copy }); });
afterEach(async () => { await db.close(); });

describe('storage limit', () => {
  it('starts off, with a 9 GB limit', async () => {
    expect(await run(staff(), 'select public.admin_video_storage() as v')).toEqual([{ v: { on_r2: false, used_bytes: 0, limit_bytes: 9 * GB } }]);
    expect(await failure(reserve('videos/a.mp4'))).toMatch(/r2_off/);
  });

  it('refuses the upload that would pass the limit, and allows it once space is free', async () => {
    await turn(true);
    for (let i = 0; i < 9; i++) await reserve(`videos/full-${i}.mp4`, GB);
    expect(await failure(reserve('videos/one-more.mp4', 1))).toMatch(/r2_full/);
    await run(service, `delete from public.r2_files where path = 'videos/full-0.mp4'`);
    await reserve('videos/one-more.mp4', GB);
  });

  it('refuses wrong sizes, wrong names and a name that is taken', async () => {
    await turn(true);
    for (const size of [0, -5, 1073741825]) expect(await failure(reserve('videos/a.mp4', size))).toMatch(/r2_file_too_large/);
    for (const path of ['receipts/a.mp4', 'videos/../a.mp4', 'videos/a.html', '/videos/a.mp4']) expect(await failure(reserve(path))).toMatch(/r2_files_path_check/);
    await reserve('videos/a.mp4');
    expect(await failure(reserve('videos/a.mp4'))).toMatch(/duplicate key/);
  });

  it('refuses settings that are out of range', async () => {
    for (const v of ['0', '1001', '1.5', '"9"']) expect(await failure(run(staff(), `update public.settings set value = $1::jsonb where key = 'r2_limit_gb'`, [v]))).toMatch(/settings_r2_values/);
  });
});

describe('playback', () => {
  it('a course lesson on R2 plays for a buyer and not for a visitor', async () => {
    const chapter = (await db.query<{ id: string }>('select id from public.chapters where course_id = $1', [cat.courseId])).rows[0]!.id;
    const id = crypto.randomUUID();
    const path = `courses/${cat.courseId}/${id}/a.mp4`;
    await run(staff(), `select public.admin_add_course_video($1,$2,$3,'On R2','published',false,60,null,$4,'video/mp4',1000,'r2')`, [cat.courseId, chapter, id, path]);
    expect(await media(member(), 'lesson', id)).toMatchObject([{ bucket: 'r2', object_path: path }]);
    expect(await media(anon, 'lesson', id)).toEqual([]);
  });

  it('a library video on R2 plays in the library and inside a lesson; older files are unchanged', async () => {
    const video = await libraryVideo('videos/a.mp4');
    expect(await media(member(), 'video', video)).toMatchObject([{ bucket: 'r2', object_path: 'videos/a.mp4' }]);
    expect(await media(anon, 'video', video)).toEqual([]);
    expect(await media(member(), 'lesson', cat.paidLessonId)).toMatchObject([{ bucket: 'course-media' }]);
    await run(staff(), 'update public.lesson_assets set object_path = null, video_id = $1 where lesson_id = $2', [video, cat.paidLessonId]);
    expect(await media(member(), 'lesson', cat.paidLessonId)).toMatchObject([{ bucket: 'r2', object_path: 'videos/a.mp4' }]);
  });
});

describe('deleting', () => {
  it('never offers a file that is in use, or one it does not know', async () => {
    await turn(true);
    await reserve('videos/a.mp4');
    expect(await deletable('videos/a.mp4')).toBe(true);
    const id = await libraryVideo('videos/a.mp4');
    expect(await deletable('videos/a.mp4')).toBe(false);
    expect(await deletable('videos/unknown.mp4')).toBe(false);
    await db.query('delete from public.videos where id = $1', [id]);
    expect(await deletable('videos/a.mp4')).toBe(true);
  });

  it('lists only unused files older than a day for cleaning', async () => {
    await turn(true);
    for (const p of ['videos/old.mp4', 'videos/used.mp4', 'videos/new.mp4']) await reserve(p);
    await libraryVideo('videos/used.mp4');
    await db.query(`update public.r2_files set created_at = now() - interval '2 days' where path <> 'videos/new.mp4'`);
    expect(await unused()).toEqual(['videos/old.mp4']);
  });
});

it('only staff with two-step verification reach the R2 functions, and nobody writes the list directly', async () => {
  await turn(true);
  for (const actor of [member(), staff('aal1')]) {
    expect(await failure(reserve('videos/a.mp4', 10, actor))).toMatch(/forbidden/);
    expect(await failure(run(actor, 'select public.admin_video_storage()'))).toMatch(/forbidden/);
    expect(await failure(run(actor, `select public.admin_r2_deletable('videos/a.mp4')`))).toMatch(/forbidden/);
    expect(await run(actor, 'select * from public.r2_files')).toEqual([]);
  }
  expect(await failure(reserve('videos/a.mp4', 10, anon))).toMatch(/permission denied/);
  expect(await failure(run(staff(), 'select public.unused_r2_files()'))).toMatch(/permission denied/);
  expect(await failure(run(staff(), 'delete from public.r2_files'))).toMatch(/permission denied/);
  expect(await failure(run(staff(), `insert into public.r2_files (path, size_bytes) values ('videos/x.mp4', 1)`))).toMatch(/permission denied/);
});
