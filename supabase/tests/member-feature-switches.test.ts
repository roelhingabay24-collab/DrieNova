import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

// Owner decision 2026-12-19: video tutorials only. The journal and the community are off for members in
// the database (migration 20261219002400); staff keep access; an admin can switch either back on.

let db: Db;
let admin: string;
let member: string;
let trade: string;
let post: string;
const adminCtx = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });
const memberCtx = () => ({ role: 'authenticated' as const, uid: member });
const memberRows = (sql: string, params: unknown[] = []) => as(db, memberCtx(), (tx) => tx.query(sql, params)).then((r) => r.rows);

beforeAll(async () => {
  db = await createDb();
  const ids = await seedCatalog(db);
  admin = await createUser(db, 'admin@example.test', 'Admin');
  member = await createUser(db, 'member@example.test', 'Member');
  await makeAdmin(db, admin);
  // A plan that includes everything, so only the switch decides.
  await db.query(
    `insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
     values ($1, $2, now() - interval '1 day', now() + interval '29 days', $3, 'test membership')`,
    [member, ids.planId, admin]);
  await db.query(`update public.plans set includes_trade_feed = true, includes_community = true where id = $1`, [ids.planId]);
  trade = (await as(db, adminCtx(), (tx) => tx.query<{ id: string }>(
    `insert into public.trade_posts (instrument, direction, entry_price, target_prices, stop_price, rationale, status, created_by)
     values ('BTCUSDT', 'long', 64000.5, '{66000}', 62500, 'Switch fixture.', 'open', $1) returning id`, [admin]))).rows[0]!.id;
  post = (await as(db, adminCtx(), (tx) => tx.query<{ id: string }>(
    `insert into public.community_posts (author_id, title, body, published_at) values ($1, 'Title', 'Switch fixture', now()) returning id`,
    [admin]))).rows[0]!.id;
});

describe('journal and community switched off for members', () => {
  it('ships both switches off', async () => {
    const { rows } = await db.query(`select key, value from public.settings where key in ('journal_for_members', 'community_for_members') order by key`);
    expect(rows).toEqual([{ key: 'community_for_members', value: false }, { key: 'journal_for_members', value: false }]);
  });

  it('refuses members journal entries, community posts, comments and staff ids, even with a plan that includes them', async () => {
    expect(await memberRows('select id from public.trade_posts')).toEqual([]);
    expect(await memberRows('select id from public.community_posts')).toEqual([]);
    expect(await memberRows(`select * from public.authorize_media('trade_chart', $1)`, [trade])).toEqual([]);
    expect(await memberRows('select public.community_staff_ids() as ids')).toEqual([{ ids: [] }]);
    expect(await failure(as(db, memberCtx(), (tx) => tx.query(
      `insert into public.comments (post_id, author_id, body) values ($1, $2, 'Hello')`, [post, member])))).toMatch(/row-level security/);
  });

  it('keeps full access for staff', async () => {
    const trades = await as(db, adminCtx(), (tx) => tx.query('select id from public.trade_posts'));
    expect(trades.rows).toHaveLength(1);
    const posts = await as(db, adminCtx(), (tx) => tx.query('select id from public.community_posts'));
    expect(posts.rows).toHaveLength(1);
  });

  it('only accepts true or false, and only staff can change the switches', async () => {
    expect(await failure(db.query(`update public.settings set value = '"yes"' where key = 'journal_for_members'`))).toMatch(/settings_member_switch_boolean/);
    const attempt = await as(db, memberCtx(), (tx) => tx.query(`update public.settings set value = 'true' where key = 'journal_for_members' returning key`));
    expect(attempt.rows).toEqual([]);
    expect(await memberRows('select id from public.trade_posts')).toEqual([]);
  });

  it('gives members access again once staff switch a feature on', async () => {
    await as(db, adminCtx(), (tx) => tx.query(`update public.settings set value = 'true' where key = 'journal_for_members'`));
    expect(await memberRows('select id from public.trade_posts')).toEqual([{ id: trade }]);
    expect(await memberRows('select id from public.community_posts')).toEqual([]); // the other switch is still off
    await as(db, adminCtx(), (tx) => tx.query(`update public.settings set value = 'false' where key = 'journal_for_members'`));
    expect(await memberRows('select id from public.trade_posts')).toEqual([]);
  });
});
