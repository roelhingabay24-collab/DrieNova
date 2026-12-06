import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

// SYNTHETIC TEST DATA: fake users, courses and videos.
let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let admin: string;
let member: string;   // active membership
let buyer: string;    // owns the course, no membership
let visitor: string;  // signed in, nothing bought

const adminCtx = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });
const user = (uid: string) => ({ role: 'authenticated' as const, uid });

async function addVideo(access: string, opts: { course?: boolean; publish?: string; expires?: string | null } = {}) {
  const { rows } = await as(db, adminCtx(), (tx) => tx.query<{ id: string }>(
    `insert into public.videos (title, category, access, course_id, object_path, publish_at, expires_at, created_by)
     values ($1, 'tutorial', $2::public.video_access, $3, 'videos/clip.mp4', ${opts.publish ?? 'now()'}, ${opts.expires ?? 'null'}, $4) returning id`,
    [`Video ${access}`, access, opts.course ? ids.courseId : null, admin]));
  return rows[0]!.id;
}
const canWatch = async (uid: string, videoId: string) =>
  (await as(db, user(uid), (tx) => tx.query<{ ok: boolean }>(`select public.can_watch(v) as ok from public.videos v where v.id = $1`, [videoId]))).rows[0]?.ok;
const signed = async (uid: string, videoId: string) =>
  (await as(db, user(uid), (tx) => tx.query(`select * from public.authorize_media('video', $1)`, [videoId]))).rows.length;

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin, 'owner');
  member = await createUser(db, 'member@example.test', 'Member');
  buyer = await createUser(db, 'buyer@example.test', 'Buyer');
  visitor = await createUser(db, 'visitor@example.test', 'Visitor');
  await db.query(`insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
                  values ($1, $2, now() - interval '1 day', now() + interval '20 days', $3, 'test')`, [member, ids.planId, admin]);
  await db.query(`insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1, $2, $3, 'test')`, [buyer, ids.courseId, admin]);
});

describe('video access rules', () => {
  it('applies each rule to members, course buyers and other accounts', async () => {
    const all = await addVideo('all_members');
    const mem = await addVideo('membership');
    const course = await addVideo('course_buyers', { course: true });
    const either = await addVideo('membership_or_course', { course: true });

    expect([await canWatch(visitor, all), await canWatch(visitor, mem), await canWatch(visitor, course), await canWatch(visitor, either)])
      .toEqual([true, false, false, false]);
    expect([await canWatch(member, all), await canWatch(member, mem), await canWatch(member, course), await canWatch(member, either)])
      .toEqual([true, true, false, true]);
    expect([await canWatch(buyer, all), await canWatch(buyer, mem), await canWatch(buyer, course), await canWatch(buyer, either)])
      .toEqual([true, false, true, true]);
  });

  it('signs the file only for members allowed to watch; locked videos stay listed', async () => {
    const mem = await addVideo('membership');
    expect(await signed(member, mem)).toBe(1);
    expect(await signed(visitor, mem)).toBe(0);
    const listed = await as(db, user(visitor), (tx) => tx.query(`select id from public.videos where id = $1`, [mem]));
    expect(listed.rows).toHaveLength(1);
  });

  it('an expired membership locks membership videos but keeps purchased-course videos', async () => {
    const mem = await addVideo('membership');
    const course = await addVideo('membership_or_course', { course: true });
    await db.query(`insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1, $2, $3, 'bought')`, [member, ids.courseId, admin]);
    await db.query(`update public.memberships set starts_at = now() - interval '40 days', ends_at = now() - interval '1 day' where user_id = $1`, [member]);
    expect(await canWatch(member, mem)).toBe(false);
    expect(await signed(member, mem)).toBe(0);
    expect(await canWatch(member, course)).toBe(true);
  });

  it('hides drafts, scheduled and expired videos from members', async () => {
    const draft = await addVideo('all_members', { publish: 'null' });
    const later = await addVideo('all_members', { publish: "now() + interval '1 day'" });
    const gone = await addVideo('all_members', { publish: "now() - interval '10 days'", expires: "now() - interval '1 day'" });
    const seen = await as(db, user(member), (tx) => tx.query<{ id: string }>(`select id from public.videos where id = any($1::uuid[])`, [[draft, later, gone]]));
    expect(seen.rows).toHaveLength(0);
    expect(await signed(member, gone)).toBe(0);
    const adminSeen = await as(db, adminCtx(), (tx) => tx.query(`select id from public.videos where id = any($1::uuid[])`, [[draft, later, gone]]));
    expect(adminSeen.rows).toHaveLength(3);
  });

  it('suspended accounts lose access', async () => {
    const all = await addVideo('all_members');
    await db.query(`update public.profiles set status = 'suspended' where id = $1`, [member]);
    expect(await canWatch(member, all)).toBeFalsy(); // not even listed
    expect(await signed(member, all)).toBe(0);
  });

  it('a course rule needs a course, and expiry must follow publication', async () => {
    expect(await failure(addVideo('course_buyers'))).toMatch(/check constraint/);
    expect(await failure(addVideo('all_members', { publish: 'now()', expires: "now() - interval '1 day'" }))).toMatch(/check constraint/);
  });
});

describe('writes', () => {
  it('only admins with MFA create, edit and delete videos', async () => {
    const id = await addVideo('membership');
    expect(await failure(as(db, user(member), (tx) =>
      tx.query(`insert into public.videos (title, category, created_by) values ('Mine', 'tutorial', $1)`, [member])))).toMatch(/row-level security/);
    expect(await failure(as(db, user(admin), (tx) =>
      tx.query(`insert into public.videos (title, category, created_by) values ('No MFA', 'tutorial', $1)`, [admin])))).toMatch(/row-level security/);
    const edit = await as(db, user(member), (tx) => tx.query(`update public.videos set access = 'all_members' where id = $1`, [id]));
    expect(edit.affectedRows ?? 0).toBe(0);
    await as(db, user(member), (tx) => tx.query(`delete from public.videos where id = $1`, [id]));
    expect((await db.query(`select 1 from public.videos where id = $1`, [id])).rows).toHaveLength(1);
    const audit = await db.query(`select 1 from public.audit_logs where entity_type = 'videos' and entity_id = $1`, [id]);
    expect(audit.rows).toHaveLength(1);
  });

  it('progress is saved only for watchable videos and only as yourself; bookmarks are private', async () => {
    const mem = await addVideo('membership');
    await as(db, user(member), (tx) => tx.query(`insert into public.video_progress (user_id, video_id, position_seconds) values ($1, $2, 95)`, [member, mem]));
    // The client's upsert: insert ... on conflict do update, as PostgREST sends it.
    await as(db, user(member), (tx) => tx.query(`insert into public.video_progress (user_id, video_id, position_seconds) values ($1, $2, 120)
      on conflict (user_id, video_id) do update set user_id = excluded.user_id, video_id = excluded.video_id, position_seconds = excluded.position_seconds`, [member, mem]));
    expect(await failure(as(db, user(visitor), (tx) =>
      tx.query(`insert into public.video_progress (user_id, video_id, position_seconds) values ($1, $2, 10)`, [visitor, mem])))).toMatch(/row-level security/);
    expect(await failure(as(db, user(visitor), (tx) =>
      tx.query(`insert into public.video_progress (user_id, video_id, position_seconds) values ($1, $2, 10)`, [member, mem])))).toMatch(/row-level security/);

    await as(db, user(visitor), (tx) => tx.query(`insert into public.video_bookmarks (user_id, video_id) values ($1, $2)`, [visitor, mem]));
    const others = await as(db, user(member), (tx) => tx.query(`select * from public.video_bookmarks`));
    expect(others.rows).toHaveLength(0);
    const own = await as(db, user(member), (tx) => tx.query<{ position_seconds: number }>(`select position_seconds from public.video_progress`));
    expect(own.rows[0]!.position_seconds).toBe(120);
  });
});
