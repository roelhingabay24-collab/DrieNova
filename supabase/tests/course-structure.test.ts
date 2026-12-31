import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Actor, type Db } from './harness';

// SYNTHETIC TEST DATA: fake members, courses and file names.
let db: Db;
let cat: Awaited<ReturnType<typeof seedCatalog>>;
let buyer: string;
let other: string;
let admin: string;
let chapter: string;
let video: string;

const uuid = () => crypto.randomUUID();
const member = (uid: string): Actor => ({ role: 'authenticated', uid });
const staff = (aal: 'aal1' | 'aal2' = 'aal2'): Actor => ({ role: 'authenticated', uid: admin, aal });
const anon: Actor = { role: 'anon' };

interface Add { course?: string; chapter?: string | null; id?: string; title?: string; status?: string; preview?: boolean; video?: string | null; path?: string | null }
async function add(o: Add = {}, actor = staff()) {
  const id = o.id ?? uuid();
  const course = o.course ?? cat.courseId;
  const path = o.path === undefined ? (o.video ? null : `courses/${course}/${id}/a.mp4`) : o.path;
  await as(db, actor, (tx) => tx.query('select public.admin_add_course_video($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
    [course, o.chapter === undefined ? chapter : o.chapter, id, o.title ?? 'A video', o.status ?? 'published', o.preview ?? false, 90, o.video ?? null, path, path && 'video/mp4', path && 1000]));
  return id;
}
const order = (outline: { id: string; lessons: string[] }[], actor = staff()) =>
  as(db, actor, (tx) => tx.query('select public.admin_order_course($1,$2::jsonb)', [cat.courseId, JSON.stringify(outline)]));
const media = async (actor: Actor, kind: string, id: string) =>
  (await as(db, actor, (tx) => tx.query<{ bucket: string; object_path: string; media_type: string }>('select * from public.authorize_media($1,$2)', [kind, id]))).rows;
/** Lesson titles as a visitor sees them on the course page. */
const outline = async (actor: Actor = anon) => (await as(db, actor, (tx) => tx.query<{ t: string }>(
  `select ch.title || ' / ' || l.title as t from public.lessons l join public.chapters ch on ch.id = l.chapter_id
    where ch.course_id = $1 order by ch.sort_order, l.sort_order`, [cat.courseId]))).rows.map((r) => r.t);
const newChapter = async (title: string, position: number, course = cat.courseId) =>
  (await db.query<{ id: string }>('insert into public.chapters (course_id, title, sort_order) values ($1,$2,$3) returning id', [course, title, position])).rows[0]!.id;

let copy: File | Blob;
beforeAll(async () => {
  db = await createDb();
  cat = await seedCatalog(db);
  buyer = await createUser(db, 'buyer@example.test');
  other = await createUser(db, 'other@example.test');
  admin = await createUser(db, 'admin@example.test');
  await makeAdmin(db, admin);
  await db.query(`insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1,$2,$3,'test grant')`, [buyer, cat.courseId, admin]);
  chapter = (await db.query<{ id: string }>('select id from public.chapters where course_id = $1', [cat.courseId])).rows[0]!.id;
  // A draft in the library: members cannot see it there.
  video = (await db.query<{ id: string }>(
    `insert into public.videos (title, category, object_path, duration_seconds) values ('Library clip', 'tutorial', 'videos/clip.webm', 90) returning id`)).rows[0]!.id;
  copy = await db.dumpDataDir('none');
  await db.close();
});
beforeEach(async () => { db = await PGlite.create({ loadDataDir: copy }); });
afterEach(async () => { await db.close(); });

describe('introduction', () => {
  it('comes first even when it is added last', async () => {
    await add({ title: 'Third' });
    await add({ chapter: null, title: 'What this course is about' });
    expect(await outline()).toEqual(['Introduction / What this course is about', 'Foundations / Reading a candle', 'Foundations / Market structure', 'Foundations / Third']);
  });

  it('allows one per course', async () => {
    await add({ chapter: null });
    expect(await failure(add({ chapter: null }))).toMatch(/intro_exists/);
    await add({ chapter: null, course: cat.draftCourseId });
  });

  it('cannot be pushed down, and no other chapter can go above it', async () => {
    await add({ chapter: null });
    expect(await failure(as(db, staff(), (tx) => tx.query('update public.chapters set sort_order = 3 where is_intro')))).toMatch(/chapters_intro_first/);
    expect(await failure(as(db, staff(), (tx) => tx.query('update public.chapters set sort_order = 0 where not is_intro')))).toMatch(/chapters_intro_first/);
  });

  it('does not take ordinary lessons', async () => {
    await add({ chapter: null });
    const intro = (await db.query<{ id: string }>('select id from public.chapters where is_intro')).rows[0]!.id;
    expect(await failure(add({ chapter: intro }))).toMatch(/chapter_not_found/);
  });

  it('is open to visitors only as a free preview', async () => {
    const free = await add({ chapter: null, preview: true });
    const paid = await add({ chapter: null, course: cat.draftCourseId });
    expect(await media(anon, 'lesson', free)).toHaveLength(1);
    expect(await media(anon, 'lesson', paid)).toEqual([]);
  });
});

describe('library video in a lesson', () => {
  it('plays for people with the course and for nobody else', async () => {
    const lesson = await add({ video });
    const file = [{ bucket: 'library-media', object_path: 'videos/clip.webm', media_type: 'video/webm' }];
    expect(await media(member(buyer), 'lesson', lesson)).toEqual(file);
    expect(await media(staff(), 'lesson', lesson)).toEqual(file);
    expect(await media(member(other), 'lesson', lesson)).toEqual([]);
    expect(await media(anon, 'lesson', lesson)).toEqual([]);
    // The library's own rules are unchanged.
    expect(await media(member(buyer), 'video', video)).toEqual([]);
  });

  it('stays closed while the lesson is a draft', async () => {
    expect(await media(member(buyer), 'lesson', await add({ video, status: 'draft' }))).toEqual([]);
  });

  it('follows a replaced file and cannot be deleted while in use', async () => {
    const lesson = await add({ video });
    await db.query(`update public.videos set object_path = 'videos/new.mp4' where id = $1`, [video]);
    expect((await media(member(buyer), 'lesson', lesson))[0]).toMatchObject({ object_path: 'videos/new.mp4', media_type: 'video/mp4' });
    const del = () => as(db, staff(), (tx) => tx.query('delete from public.videos where id = $1', [video]));
    expect(await failure(del())).toMatch(/lesson_assets_video_id_fkey/);
    await db.query('delete from public.lessons where id = $1', [lesson]);
    await del();
  });

  it('refuses a video without a file, both sources, or none', async () => {
    const empty = (await db.query<{ id: string }>(`insert into public.videos (title, category) values ('No file', 'tutorial') returning id`)).rows[0]!.id;
    expect(await failure(add({ video: empty }))).toMatch(/video_missing/);
    expect(await failure(add({ video, path: 'courses/x/y/a.mp4' }))).toMatch(/video_missing/);
    expect(await failure(add({ path: null }))).toMatch(/video_missing/);
    expect(await failure(add({ path: 'courses/someone-else/a.mp4' }))).toMatch(/video_missing/);
    expect(await failure(db.query('update public.lesson_assets set video_id = $1', [video]))).toMatch(/lesson_assets_one_source/);
  });

  it('keeps uploaded files working', async () => {
    const lesson = await add();
    expect(await media(member(buyer), 'lesson', lesson)).toEqual([{ bucket: 'course-media', object_path: `courses/${cat.courseId}/${lesson}/a.mp4`, media_type: 'video/mp4' }]);
    expect(await media(member(buyer), 'lesson', cat.paidLessonId)).toHaveLength(1);
  });

  it('leaves nothing behind when it fails', async () => {
    const before = await outline(staff());
    expect(await failure(add({ chapter: null, title: ' ' }))).toMatch(/title_invalid/);
    expect(await failure(add({ chapter: null, title: 'Again', id: cat.paidLessonId }))).toMatch(/duplicate key/);
    expect(await outline(staff())).toEqual(before);
    expect((await db.query('select 1 from public.chapters where is_intro')).rows).toEqual([]);
  });
});

describe('order', () => {
  it('moves chapters and lessons, also between chapters, and keeps the introduction first', async () => {
    await add({ chapter: null, title: 'Intro' });
    const second = await newChapter('Practice', 2);
    await order([{ id: second, lessons: [cat.paidLessonId] }, { id: chapter, lessons: [cat.previewLessonId] }]);
    expect(await outline()).toEqual(['Introduction / Intro', 'Practice / Market structure', 'Foundations / Reading a candle']);
  });

  it('refuses an outline that misses, repeats or borrows something', async () => {
    const foreign = await newChapter('Other course', 1, cat.draftCourseId);
    const both = [cat.previewLessonId, cat.paidLessonId];
    for (const bad of [
      [], [{ id: chapter, lessons: [cat.paidLessonId] }], [{ id: chapter, lessons: [...both, cat.paidLessonId] }],
      [{ id: foreign, lessons: both }], [{ id: chapter, lessons: both }, { id: foreign, lessons: [] }],
    ]) expect(await failure(order(bad))).toMatch(/outline_changed/);
    expect(await outline()).toEqual(['Foundations / Reading a candle', 'Foundations / Market structure']);
  });

  it('writes audit rows only for what moved', async () => {
    const count = async () => (await db.query<{ n: number }>(`select count(*)::int n from public.audit_logs where entity_type in ('lessons','chapters')`)).rows[0]!.n;
    const before = await count();
    await order([{ id: chapter, lessons: [cat.previewLessonId, cat.paidLessonId] }]);
    expect(await count()).toBe(before);
    await order([{ id: chapter, lessons: [cat.paidLessonId, cat.previewLessonId] }]);
    expect(await count()).toBe(before + 2);
  });
});

describe('renaming and deleting', () => {
  const rename = (actor: Actor) => as(db, actor, (tx) => tx.query(`update public.chapters set title = 'Renamed' where id = $1 returning id`, [chapter]));
  const drop = (table: 'chapters' | 'lessons', id: string, actor: Actor) => as(db, actor, (tx) => tx.query(`delete from public.${table} where id = $1 returning id`, [id]));
  const count = async (sql: string, args: unknown[] = []) => (await db.query<{ n: number }>(`select count(*)::int n from ${sql}`, args)).rows[0]!.n;

  it('staff rename a chapter, and a blank name is refused', async () => {
    expect((await rename(staff())).rows).toHaveLength(1);
    expect((await outline())[0]).toBe('Renamed / Reading a candle');
    expect(await failure(as(db, staff(), (tx) => tx.query(`update public.chapters set title = '' where id = $1`, [chapter])))).toMatch(/chapters_title_check/);
  });

  it('deleting a chapter takes its lessons and progress, keeps the library video and leaves an audit trail', async () => {
    const lesson = await add({ video });
    await db.query('insert into public.lesson_progress (user_id, lesson_id, position_seconds) values ($1,$2,5)', [buyer, lesson]);
    expect((await drop('chapters', chapter, staff())).rows).toHaveLength(1);
    expect(await outline()).toEqual([]);
    expect(await count('public.lesson_progress where lesson_id = $1', [lesson])).toBe(0);
    expect(await count('public.videos where id = $1', [video])).toBe(1);
    expect(await count(`public.audit_logs where action = 'delete' and actor_id = $1 and entity_id in ($2, $3)`, [admin, chapter, lesson])).toBe(2);
  });

  it('deleting one lesson leaves the others, and the course can still be reordered', async () => {
    await drop('lessons', cat.previewLessonId, staff());
    expect(await outline()).toEqual(['Foundations / Market structure']);
    await order([{ id: chapter, lessons: [cat.paidLessonId] }]);
  });

  it('a deleted introduction can be added again', async () => {
    await add({ chapter: null });
    const intro = (await db.query<{ id: string }>('select id from public.chapters where course_id = $1 and is_intro', [cat.courseId])).rows[0]!.id;
    await drop('chapters', intro, staff());
    await add({ chapter: null, title: 'New intro' });
    expect((await outline())[0]).toBe('Introduction / New intro');
  });

  it('nobody else can rename or delete', async () => {
    for (const actor of [member(buyer), staff('aal1')]) {
      expect((await rename(actor)).rows).toEqual([]);
      expect((await drop('chapters', chapter, actor)).rows).toEqual([]);
      expect((await drop('lessons', cat.paidLessonId, actor)).rows).toEqual([]);
    }
    expect(await failure(drop('chapters', chapter, anon))).toMatch(/permission denied/);
    expect(await outline()).toHaveLength(2);
  });
});

it('only staff with two-step verification can use the editor functions', async () => {
  const same = [{ id: chapter, lessons: [cat.previewLessonId, cat.paidLessonId] }];
  for (const actor of [member(buyer), staff('aal1')]) {
    expect(await failure(add({}, actor))).toMatch(/forbidden/);
    expect(await failure(order(same, actor))).toMatch(/forbidden/);
  }
  expect(await failure(add({}, anon))).toMatch(/permission denied/);
  expect(await failure(order(same, anon))).toMatch(/permission denied/);
});
