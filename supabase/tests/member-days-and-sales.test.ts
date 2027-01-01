import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

// SYNTHETIC TEST DATA.
type Quote = { order_id: string; total_minor: number };
let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let admin: string;
let alice: string;
let bob: string;
let yearly: string;
let events = 0;
const service = { role: 'service_role' as const };
const user = (uid: string) => ({ role: 'authenticated' as const, uid });
const adminCtx = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });

const buy = async (uid: string, kind: 'plan' | 'course', id: string) => (await as(db, service, (tx) =>
  tx.query<{ q: Quote }>(`select public.create_checkout_order($1, $2, $3) as q`, [uid, kind, id]))).rows[0]!.q;
const pay = async (q: Quote) => as(db, service, (tx) =>
  tx.query(`select public.apply_payment_event($1, 'test', 'paid', $2, null, null, $3, 'PHP', false)`, [`evt${events++}`, q.order_id, q.total_minor]));
const order = async (uid: string, kind: 'plan' | 'course', id: string) => pay(await buy(uid, kind, id));
const daysLeft = async (uid: string) => Number((await db.query<{ d: string }>(
  `select round(extract(epoch from max(ends_at) - now()) / 86400, 1) as d from public.memberships where user_id = $1 and revoked_at is null`, [uid])).rows[0]!.d);
const setEnd = (uid: string, days: number) => db.query(
  `update public.memberships set starts_at = now() - interval '60 days', ends_at = now() + make_interval(days => $2) where user_id = $1`, [uid, days]);
const opens = async (uid: string, kind: 'lesson' | 'video', id: string) => (await as(db, user(uid), (tx) =>
  tx.query(`select * from public.authorize_media($1, $2)`, [kind, id]))).rows.length === 1;
const offers = async (uid: string | null) => (await as(db, uid ? user(uid) : { role: 'anon' as const }, (tx) =>
  tx.query<{ plan_id: string; total_minor: number; label: string }>(`select * from public.plan_offers()`))).rows;
const setSale = (price: number, starts = 'null', ends = `now() + interval '5 days'`, actor: Parameters<typeof as>[1] = adminCtx()) => as(db, actor, (tx) =>
  tx.query(`select public.admin_set_plan_sale($1, $2, ${starts}, ${ends})`, [yearly, price]));

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin, 'owner');
  alice = await createUser(db, 'alice@example.test', 'Alice');
  bob = await createUser(db, 'bob@example.test', 'Bob');
  yearly = (await db.query<{ id: string }>(
    `insert into public.plans (slug, name, price_minor, duration_days, enabled) values ('yearly', 'Yearly', 249900, 365, true) returning id`)).rows[0]!.id;
});

describe('membership days add up', () => {
  it('1 day left and a 30-day renewal make 31 days', async () => {
    await order(alice, 'plan', ids.planId);
    await setEnd(alice, 1);
    await order(alice, 'plan', ids.planId);
    expect(await daysLeft(alice)).toBe(31);
  });

  it('20 days left on one plan and a 365-day plan make 385 days, and the new plan starts at once', async () => {
    await order(alice, 'plan', ids.planId);
    await setEnd(alice, 20);
    await order(alice, 'plan', yearly);
    expect(await daysLeft(alice)).toBe(385);
    const { rows } = await db.query<{ now: boolean }>(`select starts_at <= now() as now from public.memberships where user_id = $1 and plan_id = $2`, [alice, yearly]);
    expect(rows).toEqual([{ now: true }]);
    await order(alice, 'plan', ids.planId); // and back again
    expect(await daysLeft(alice)).toBe(415);
  });

  it('counts from today after the membership ended, and ignores refunded days', async () => {
    await order(alice, 'plan', ids.planId);
    await setEnd(alice, -3);
    await order(alice, 'plan', yearly);
    expect(await daysLeft(alice)).toBe(365);
    await db.query(`update public.memberships set revoked_at = now(), revoke_reason = 'refund' where user_id = $1`, [alice]);
    await order(alice, 'plan', ids.planId);
    expect(await daysLeft(alice)).toBe(30);
  });

  it('days given by staff add up the same way', async () => {
    await order(alice, 'plan', ids.planId);
    await as(db, adminCtx(), (tx) => tx.query(`select public.admin_grant_access($1, 'plan', $2, 'goodwill days', 10)`, [alice, yearly]));
    expect(await daysLeft(alice)).toBe(40);
  });

  it('a bought course stays open after the membership ends; membership videos lock', async () => {
    const video = (await db.query<{ id: string }>(
      `insert into public.videos (title, category, access, object_path, publish_at, created_by) values ('Members only', 'tutorial', 'membership', 'videos/a.mp4', now(), $1) returning id`, [admin])).rows[0]!.id;
    await order(alice, 'course', ids.courseId);
    await order(alice, 'plan', ids.planId);
    expect([await opens(alice, 'lesson', ids.paidLessonId), await opens(alice, 'video', video)]).toEqual([true, true]);
    await setEnd(alice, -1);
    expect([await opens(alice, 'lesson', ids.paidLessonId), await opens(alice, 'video', video)]).toEqual([true, false]);
    expect((await db.query(`select ends_at from public.entitlements where user_id = $1`, [alice])).rows).toEqual([{ ends_at: null }]);
    expect(await opens(bob, 'lesson', ids.paidLessonId)).toBe(false); // never bought
  });
});

describe('plan sales', () => {
  it('shows the price checkout charges, to visitors and members, and returns to the normal price at the end', async () => {
    await setSale(199900);
    expect(await offers(null)).toMatchObject([{ plan_id: yearly, total_minor: 199900, label: 'Sale' }]);
    const started = await buy(alice, 'plan', yearly);
    expect(started.total_minor).toBe(199900);
    await db.query(`update public.promotions set ends_at = now() - interval '1 second' where is_plan_sale`);
    expect(await offers(null)).toEqual([]);
    expect((await buy(bob, 'plan', yearly)).total_minor).toBe(249900);
    await pay(started); // an order started during the sale keeps its price
    expect(await daysLeft(alice)).toBe(365);
  });

  it('starts on its start date', async () => {
    await setSale(199900, `now() + interval '1 day'`);
    expect(await offers(alice)).toEqual([]);
    expect((await buy(alice, 'plan', yearly)).total_minor).toBe(249900);
  });

  it('gives each person the sale price once, and shows that person the normal price afterwards', async () => {
    await setSale(199900);
    await order(alice, 'plan', yearly);
    expect(await offers(alice)).toEqual([]);
    expect((await buy(alice, 'plan', yearly)).total_minor).toBe(249900);
    expect(await offers(bob)).toHaveLength(1);
  });

  it('agrees with checkout when another automatic promotion is better', async () => {
    await setSale(199900);
    await db.query(`insert into public.promotions (label, enabled, discount_type, discount_value, scope) values ('Everything half off', true, 'percent', 50, 'all')`);
    const shown = (await offers(alice)).find((o) => o.plan_id === yearly)!.total_minor;
    expect(shown).toBe((await buy(alice, 'plan', yearly)).total_minor);
    expect(shown).toBe(124950);
  });

  it('can be changed, ended and started again', async () => {
    await setSale(199900);
    await setSale(189900);
    expect((await offers(null))[0]!.total_minor).toBe(189900);
    await as(db, adminCtx(), (tx) => tx.query(`select public.admin_end_plan_sale($1)`, [yearly]));
    expect(await offers(null)).toEqual([]);
    await setSale(179900);
    await db.query(`update public.promotions set ends_at = now() - interval '1 second' where is_plan_sale and enabled`);
    await setSale(169900);
    expect((await offers(null))[0]!.total_minor).toBe(169900);
  });

  it('refuses bad prices, bad dates, members and staff without two-step verification', async () => {
    expect(await failure(setSale(249900))).toMatch(/sale_price_invalid/);
    expect(await failure(setSale(100))).toMatch(/sale_price_invalid/);
    expect(await failure(setSale(199900, 'null', `now() - interval '1 day'`))).toMatch(/sale_time_invalid/);
    expect(await failure(setSale(199900, `now() + interval '6 days'`))).toMatch(/sale_time_invalid/);
    expect(await failure(setSale(199900, 'null', 'null'))).toMatch(/sale_time_invalid/);
    expect(await failure(setSale(1999, 'null', `now() + interval '1 day'`, user(alice)))).toMatch(/forbidden/);
    expect(await failure(setSale(199900, 'null', `now() + interval '1 day'`, user(admin)))).toMatch(/forbidden/);
    expect(await failure(as(db, user(alice), (tx) => tx.query(`select public.admin_end_plan_sale($1)`, [yearly])))).toMatch(/forbidden/);
  });
});

describe('lesson publish time', () => {
  it('is set when a lesson is first published', async () => {
    const at = async (id: string) => (await db.query<{ p: Date | null }>(`select published_at as p from public.lessons where id = $1`, [id])).rows[0]!.p;
    expect(await at(ids.paidLessonId)).not.toBeNull();
    const { rows } = await db.query<{ id: string }>(`insert into public.lessons (chapter_id, title, status) select chapter_id, 'Draft', 'draft' from public.lessons where id = $1 returning id`, [ids.paidLessonId]);
    expect(await at(rows[0]!.id)).toBeNull();
    await db.query(`update public.lessons set status = 'published' where id = $1`, [rows[0]!.id]);
    expect(await at(rows[0]!.id)).not.toBeNull();
  });
});
