import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let alice: string;
let bob: string;
let admin: string;

beforeAll(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  alice = await createUser(db, 'alice@example.test', 'Alice');
  bob = await createUser(db, 'bob@example.test', 'Bob');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
});

describe('profiles', () => {
  it('creates a profile on signup', async () => {
    const { rows } = await db.query<{ display_name: string }>('select display_name from public.profiles where id = $1', [alice]);
    expect(rows[0]?.display_name).toBe('Alice');
  });

  it('lets a member rename themself but not others or their own status', async () => {
    await as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`update public.profiles set display_name = 'Alice T' where id = $1`, [alice]));
    const other = await as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`update public.profiles set display_name = 'Hacked' where id = $1`, [bob]));
    expect(other.affectedRows).toBe(0);
    const status = await failure(as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`update public.profiles set status = 'active' where id = $1`, [alice])));
    expect(status).toMatch(/permission denied/);
  });
});

describe('catalog visibility', () => {
  it('shows published courses to anonymous visitors and hides drafts', async () => {
    const { rows } = await as(db, { role: 'anon' }, (tx) => tx.query<{ slug: string }>('select slug from public.courses'));
    expect(rows.map((r) => r.slug)).toEqual(['price-action-101']);
  });

  it('never exposes lesson asset object keys to members or visitors', async () => {
    const anon = await failure(as(db, { role: 'anon' }, (tx) => tx.query('select * from public.lesson_assets')));
    expect(anon).toMatch(/permission denied/);
    const member = await as(db, { role: 'authenticated', uid: alice }, (tx) => tx.query('select * from public.lesson_assets'));
    expect(member.rows).toHaveLength(0);
  });

  it('blocks visitors and members from writing catalog content', async () => {
    const anon = await failure(as(db, { role: 'anon' }, (tx) =>
      tx.query(`update public.courses set price_minor = 1 where id = $1`, [ids.courseId])));
    expect(anon).toMatch(/permission denied/);
    const member = await as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`update public.courses set price_minor = 1 where id = $1`, [ids.courseId]));
    expect(member.affectedRows).toBe(0);
  });
});

describe('admin MFA enforcement', () => {
  it('treats an admin without an aal2 session as a regular member', async () => {
    const res = await as(db, { role: 'authenticated', uid: admin, aal: 'aal1' }, (tx) =>
      tx.query<{ slug: string }>('select slug from public.courses order by slug'));
    expect(res.rows.map((r) => r.slug)).toEqual(['price-action-101']);
    const write = await as(db, { role: 'authenticated', uid: admin, aal: 'aal1' }, (tx) =>
      tx.query(`update public.courses set title = 'Changed' where id = $1`, [ids.courseId]));
    expect(write.affectedRows).toBe(0);
  });

  it('grants admin capability with aal2 and records an audit entry', async () => {
    const res = await as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
      tx.query<{ slug: string }>('select slug from public.courses order by slug'));
    expect(res.rows).toHaveLength(2);
    await as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
      tx.query(`update public.courses set summary = 'Learn to read raw price.' where id = $1`, [ids.courseId]));
    const audit = await db.query<{ actor_id: string; changes: Record<string, unknown> }>(
      `select actor_id, changes from public.audit_logs where entity_type = 'courses' and action = 'update' order by id desc limit 1`);
    expect(audit.rows[0]?.actor_id).toBe(admin);
    expect(Object.keys(audit.rows[0]!.changes)).toEqual(['summary']);
  });

  it('prevents members from reading audit logs or assigning roles', async () => {
    const logs = await as(db, { role: 'authenticated', uid: alice }, (tx) => tx.query('select * from public.audit_logs'));
    expect(logs.rows).toHaveLength(0);
    const insert = await failure(as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [alice])));
    expect(insert).toMatch(/permission denied/);
    const rpc = await failure(as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
      tx.query(`select public.owner_set_role($1, 'admin', true, 'promote alice')`, [alice])));
    expect(rpc).toMatch(/forbidden/);
  });
});

describe('lesson media authorization', () => {
  const media = (actor: Parameters<typeof as>[1], lessonId: string) =>
    as(db, actor, (tx) => tx.query<{ object_path: string }>(`select * from public.authorize_media('lesson', $1)`, [lessonId]));

  it('serves preview lessons to anonymous visitors', async () => {
    expect((await media({ role: 'anon' }, ids.previewLessonId)).rows).toHaveLength(1);
  });

  it('denies paid lessons to visitors and unpaid members', async () => {
    expect((await media({ role: 'anon' }, ids.paidLessonId)).rows).toHaveLength(0);
    expect((await media({ role: 'authenticated', uid: alice }, ids.paidLessonId)).rows).toHaveLength(0);
  });

  it('serves paid lessons once entitled, and stops after revocation or expiry', async () => {
    const ent = await db.query<{ id: string }>(
      `insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1, $2, $3, 'test grant') returning id`,
      [bob, ids.courseId, admin]);
    expect((await media({ role: 'authenticated', uid: bob }, ids.paidLessonId)).rows).toHaveLength(1);
    expect((await media({ role: 'authenticated', uid: alice }, ids.paidLessonId)).rows).toHaveLength(0);

    await db.query(`update public.entitlements set revoked_at = now() where id = $1`, [ent.rows[0]!.id]);
    expect((await media({ role: 'authenticated', uid: bob }, ids.paidLessonId)).rows).toHaveLength(0);

    await db.query(
      `insert into public.entitlements (user_id, course_id, granted_by, reason, starts_at, ends_at)
       values ($1, $2, $3, 'expired grant', now() - interval '10 days', now() - interval '1 day')`, [bob, ids.courseId, admin]);
    expect((await media({ role: 'authenticated', uid: bob }, ids.paidLessonId)).rows).toHaveLength(0);
  });

  it('denies a suspended member even with an entitlement', async () => {
    const carol = await createUser(db, 'carol@example.test', 'Carol');
    await db.query(`insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1, $2, $3, 'grant')`,
      [carol, ids.courseId, admin]);
    expect((await media({ role: 'authenticated', uid: carol }, ids.paidLessonId)).rows).toHaveLength(1);
    await db.query(`update public.profiles set status = 'suspended' where id = $1`, [carol]);
    expect((await media({ role: 'authenticated', uid: carol }, ids.paidLessonId)).rows).toHaveLength(0);
  });

  it('supports PostgREST-style upserts of progress and keeps completion sticky', async () => {
    const upsert = (body: string) => as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`insert into public.lesson_progress (user_id, lesson_id, position_seconds${body ? ', completed_at' : ''})
                values ($1, $2, 90${body ? `, '2000-01-01'` : ''})
                on conflict (user_id, lesson_id) do update set user_id = excluded.user_id, lesson_id = excluded.lesson_id,
                  position_seconds = excluded.position_seconds${body ? ', completed_at = excluded.completed_at' : ''}`,
        [alice, ids.previewLessonId]));
    await upsert('complete');
    await upsert('');
    const { rows } = await db.query<{ position_seconds: number; completed_at: Date | null }>(
      'select position_seconds, completed_at from public.lesson_progress where user_id = $1 and lesson_id = $2', [alice, ids.previewLessonId]);
    expect(rows[0]!.position_seconds).toBe(90);
    // client-supplied timestamp replaced by the server clock, and not cleared by later saves
    expect(rows[0]!.completed_at!.getUTCFullYear()).toBeGreaterThan(2000);
  });

  it('only records progress for lessons the member may watch', async () => {
    await as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`insert into public.lesson_progress (user_id, lesson_id, position_seconds) values ($1, $2, 30) on conflict (user_id, lesson_id) do nothing`, [alice, ids.previewLessonId]));
    const denied = await failure(as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`insert into public.lesson_progress (user_id, lesson_id) values ($1, $2)`, [alice, ids.paidLessonId])));
    expect(denied).toMatch(/row-level security/);
    const forged = await failure(as(db, { role: 'authenticated', uid: alice }, (tx) =>
      tx.query(`insert into public.lesson_progress (user_id, lesson_id) values ($1, $2)`, [bob, ids.previewLessonId])));
    expect(forged).toMatch(/row-level security/);
  });
});

describe('member-private commerce data', () => {
  it('blocks direct client writes to orders, entitlements and memberships', async () => {
    for (const sql of [
      `insert into public.orders (user_id, subtotal_minor, total_minor) values ('${alice}', 1, 1)`,
      `insert into public.entitlements (user_id, course_id, granted_by, reason) values ('${alice}', '${ids.courseId}', '${alice}', 'self grant')`,
      `insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason) values ('${alice}', '${ids.planId}', now(), now() + interval '1 day', '${alice}', 'self')`,
    ]) {
      expect(await failure(as(db, { role: 'authenticated', uid: alice }, (tx) => tx.query(sql)))).toMatch(/permission denied/);
    }
  });

  it('keeps payment RPCs away from members and visitors', async () => {
    for (const actor of [{ role: 'anon' as const }, { role: 'authenticated' as const, uid: alice, aal: 'aal2' as const }]) {
      const msg = await failure(as(db, actor, (tx) =>
        tx.query(`select public.apply_payment_event('evt_x', 'payment.paid', 'paid', null, null, null, 1, 'PHP', false)`)));
      expect(msg).toMatch(/permission denied/);
    }
  });

  it('hides other members’ entitlements', async () => {
    const res = await as(db, { role: 'authenticated', uid: alice }, (tx) => tx.query('select * from public.entitlements'));
    expect(res.rows).toHaveLength(0);
  });
});
