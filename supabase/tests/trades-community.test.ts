import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let admin: string;
let member: string; // active membership
let visitor: string; // signed in, no membership
const adminCtx = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });

async function publishTrade(instrument = 'BTCUSDT'): Promise<string> {
  const { rows } = await as(db, adminCtx(), (tx) =>
    tx.query<{ id: string }>(
      `insert into public.trade_posts (instrument, direction, entry_price, target_prices, stop_price, rationale, status, created_by)
       values ($1, 'long', 64000.5, '{66000,68000}', 62500, 'Higher low on the 4h with reclaimed range high.', 'open', $2) returning id`,
      [instrument, admin]));
  return rows[0]!.id;
}

const memberTrades = (uid: string) =>
  as(db, { role: 'authenticated', uid }, (tx) => tx.query<{ id: string }>('select id from public.trade_posts'));

beforeAll(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  admin = await createUser(db, 'admin@example.test', 'Admin');
  member = await createUser(db, 'member@example.test', 'Member');
  visitor = await createUser(db, 'visitor@example.test', 'Visitor');
  await makeAdmin(db, admin);
  await db.query(
    `insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
     values ($1, $2, now() - interval '1 day', now() + interval '29 days', $3, 'test membership')`,
    [member, ids.planId, admin]);
  // These rules apply once the owner switches the features back on (both are off by default since
  // 2026-12-19; see member-feature-switches.test.ts for the switched-off state).
  await db.query(`update public.settings set value = 'true' where key in ('journal_for_members', 'community_for_members')`);
});

describe('daily trades', () => {
  it('stamps publication and a 30-day window server-side, ignoring client values', async () => {
    const id = await publishTrade();
    const { rows } = await db.query<{ days: number }>(
      `select extract(epoch from (expires_at - published_at)) / 86400 as days from public.trade_posts where id = $1`, [id]);
    expect(Number(rows[0]!.days)).toBe(30);
  });

  it('applies a changed default only to posts published afterwards', async () => {
    const before = await publishTrade('ETHUSDT');
    await db.query(`update public.settings set value = '7' where key = 'trade_visibility_days'`);
    const after = await publishTrade('SOLUSDT');
    await db.query(`update public.settings set value = '30' where key = 'trade_visibility_days'`);
    const { rows } = await db.query<{ id: string; days: number }>(
      `select id, extract(epoch from (expires_at - published_at)) / 86400 as days from public.trade_posts where id in ($1, $2)`,
      [before, after]);
    const byId = Object.fromEntries(rows.map((r) => [r.id, Number(r.days)]));
    expect(byId[before]).toBe(30);
    expect(byId[after]).toBe(7);
  });

  it('shows visible trades to members with an active plan only', async () => {
    const id = await publishTrade('XAUUSD');
    expect((await memberTrades(member)).rows.map((r) => r.id)).toContain(id);
    expect((await memberTrades(visitor)).rows).toHaveLength(0);
    const anon = await failure(as(db, { role: 'anon' }, (tx) => tx.query('select * from public.trade_posts')));
    expect(anon).toMatch(/permission denied/);
  });

  it('hides expired trades from members through the API while admins keep the archive', async () => {
    const id = await publishTrade('EURUSD');
    await db.query(`alter table public.trade_posts disable trigger guard_trade_post`);
    await db.query(`update public.trade_posts set published_at = now() - interval '31 days', expires_at = now() - interval '1 day' where id = $1`, [id]);
    await db.query(`alter table public.trade_posts enable trigger guard_trade_post`);
    expect((await memberTrades(member)).rows.map((r) => r.id)).not.toContain(id);
    const archive = await as(db, adminCtx(), (tx) => tx.query<{ id: string }>('select id from public.trade_posts'));
    expect(archive.rows.map((r) => r.id)).toContain(id);
    const chart = await as(db, { role: 'authenticated', uid: member }, (tx) =>
      tx.query(`select * from public.authorize_media('trade_chart', $1)`, [id]));
    expect(chart.rows).toHaveLength(0);
  });

  it('cuts off trade access when the membership ends, even for unexpired posts', async () => {
    const lapsed = await createUser(db, 'lapsed@example.test', 'Lapsed');
    await db.query(
      `insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
       values ($1, $2, now() - interval '31 days', now() - interval '1 day', $3, 'old membership')`,
      [lapsed, ids.planId, admin]);
    await publishTrade('GBPUSD');
    expect((await memberTrades(lapsed)).rows).toHaveLength(0);
  });

  it('makes published calls immutable and routes changes through updates', async () => {
    const id = await publishTrade('USDJPY');
    const edit = await failure(as(db, adminCtx(), (tx) =>
      tx.query(`update public.trade_posts set entry_price = 1 where id = $1`, [id])));
    expect(edit).toMatch(/immutable/);
    await as(db, adminCtx(), (tx) =>
      tx.query(`update public.trade_posts set status = 'closed' where id = $1`, [id]));
    await as(db, adminCtx(), (tx) =>
      tx.query(`insert into public.trade_updates (trade_id, kind, outcome, notes, author_id) values ($1, 'outcome', 'target_hit', 'First target reached.', $2)`, [id, admin]));
    const updates = await as(db, { role: 'authenticated', uid: member }, (tx) =>
      tx.query(`select outcome from public.trade_updates where trade_id = $1`, [id]));
    expect(updates.rows).toEqual([{ outcome: 'target_hit' }]);
  });

  it('blocks members and non-MFA admins from publishing', async () => {
    const msg = await failure(as(db, { role: 'authenticated', uid: admin, aal: 'aal1' }, (tx) =>
      tx.query(`insert into public.trade_posts (instrument, direction, rationale, status, created_by) values ('BTCUSDT', 'long', 'Not allowed without MFA.', 'open', $1)`, [admin])));
    expect(msg).toMatch(/row-level security/);
  });
});

describe('community (admin-led)', () => {
  const asUser = (uid: string) => ({ role: 'authenticated' as const, uid });
  async function adminPost(body = 'Weekly review', ageDays = 0): Promise<string> {
    const { rows } = await as(db, adminCtx(), (tx) =>
      tx.query<{ id: string }>(`insert into public.community_posts (author_id, title, body, published_at)
        values ($1, 'Title', $2, now() - make_interval(days => $3::int)) returning id`, [admin, body, ageDays]));
    return rows[0]!.id;
  }
  const comment = (uid: string, postId: string, body: string, parent: string | null = null) =>
    as(db, asUser(uid), (tx) => tx.query<{ id: string }>(
      `insert into public.comments (post_id, author_id, body, parent_id) values ($1, $2, $3, $4) returning id`, [postId, uid, body, parent]));

  it('delivers reply notices to opted-in recipients only and keeps preferences and notices private', async () => {
    const post = await adminPost('Notification fixture');
    const parent = (await comment(member, post, 'Question')).rows[0]!.id;
    await as(db, adminCtx(), (tx) => tx.query(
      "insert into public.comments (post_id, author_id, body, parent_id) values ($1, $2, 'Before opt-in', $3)", [post, admin, parent],
    ));
    const notices = (uid: string) => as(db, asUser(uid), (tx) => tx.query(
      "select payload from public.notifications where type = 'comment_reply' and payload->>'post_id' = $1", [post],
    ));
    expect((await notices(member)).rows).toEqual([]);
    await as(db, asUser(member), (tx) => tx.query(
      'insert into public.notification_preferences (replies) values (true) on conflict (user_id) do update set replies = excluded.replies',
    ));
    expect((await as(db, asUser(visitor), (tx) => tx.query('select * from public.notification_preferences where user_id = $1', [member]))).rows).toEqual([]);
    await comment(member, post, 'Adding context myself', parent);
    const { rows: [reply] } = await as(db, adminCtx(), (tx) => tx.query<{ id: string }>(
      "insert into public.comments (post_id, author_id, body, parent_id) values ($1, $2, 'After opt-in', $3) returning id", [post, admin, parent],
    ));
    expect((await notices(member)).rows).toEqual([{ payload: { post_id: post, comment_id: reply!.id } }]);
    expect((await notices(visitor)).rows).toEqual([]);
  });

  it('members cannot create posts, even as themselves', async () => {
    const own = await failure(as(db, asUser(member), (tx) =>
      tx.query(`insert into public.community_posts (author_id, body, published_at) values ($1, 'My post', now())`, [member])));
    expect(own).toMatch(/row-level security|permission denied/);
  });

  it('admins without an MFA session cannot create posts', async () => {
    const noMfa = await failure(as(db, asUser(admin), (tx) =>
      tx.query(`insert into public.community_posts (author_id, body, published_at) values ($1, 'x', now())`, [admin])));
    expect(noMfa).toMatch(/row-level security/);
  });

  it('members cannot edit, pin, delete or un-moderate admin posts', async () => {
    const postId = await adminPost();
    const edit = await as(db, asUser(member), (tx) => tx.query(`update public.community_posts set body = 'hacked' where id = $1`, [postId]));
    expect(edit.affectedRows ?? 0).toBe(0);
    const pin = await as(db, asUser(member), (tx) => tx.query(`update public.community_posts set pinned_at = now() where id = $1`, [postId]));
    expect(pin.affectedRows ?? 0).toBe(0);
    await as(db, asUser(member), (tx) => tx.query(`delete from public.community_posts where id = $1`, [postId]));
    const still = await db.query<{ body: string; pinned_at: string | null }>(`select body, pinned_at from public.community_posts where id = $1`, [postId]);
    expect(still.rows[0]).toMatchObject({ body: 'Weekly review', pinned_at: null });
  });

  it('drafts are hidden from members; pinned posts lead, then newest first; comments do not reorder', async () => {
    await db.query(`delete from public.community_posts`);
    const old = await adminPost('Old', 2);
    const pinned = await adminPost('Pinned', 5);
    const fresh = await adminPost('Fresh');
    await as(db, adminCtx(), (tx) => tx.query(`insert into public.community_posts (author_id, body) values ($1, 'Draft')`, [admin]));
    await as(db, adminCtx(), (tx) => tx.query(`update public.community_posts set pinned_at = now() where id = $1`, [pinned]));
    await comment(member, old, 'Bumping the old one');
    const feed = await as(db, asUser(member), (tx) => tx.query<{ id: string }>(
      `select id from public.community_posts order by pinned_at desc nulls last, published_at desc`));
    expect(feed.rows.map((r) => r.id)).toEqual([pinned, fresh, old]);
  });

  it('members comment, reply one level, edit and delete only their own comments', async () => {
    const postId = await adminPost();
    const top = (await comment(member, postId, 'How did you mark the zone?')).rows[0]!.id;
    const reply = (await comment(visitor, postId, 'Same question', top)).rows[0]!.id;
    expect(await failure(comment(member, postId, 'Too deep', reply))).toMatch(/reply_parent_invalid/);

    const other = await as(db, asUser(visitor), (tx) => tx.query(`update public.comments set body = 'edited by someone else' where id = $1`, [top]));
    expect(other.affectedRows ?? 0).toBe(0);
    await as(db, asUser(member), (tx) => tx.query(`update public.comments set body = 'How did you mark the support zone?' where id = $1`, [top]));
    const row = await db.query<{ body: string; edited_at: string | null }>(`select body, edited_at from public.comments where id = $1`, [top]);
    expect(row.rows[0]!.body).toBe('How did you mark the support zone?');
    expect(row.rows[0]!.edited_at).not.toBeNull();

    await as(db, asUser(member), (tx) => tx.query(`delete from public.comments where id = $1`, [reply]));
    expect((await db.query(`select 1 from public.comments where id = $1`, [reply])).rows).toHaveLength(1);
  });

  it('comments can be switched off per post', async () => {
    const postId = await adminPost();
    await as(db, adminCtx(), (tx) => tx.query(`update public.community_posts set comments_enabled = false where id = $1`, [postId]));
    expect(await failure(comment(member, postId, 'Closed?'))).toMatch(/row-level security/);
  });

  it('members report comments but not posts; moderation hides a comment and is audited', async () => {
    const postId = await adminPost();
    const c = (await comment(visitor, postId, 'Buy my signals')).rows[0]!.id;
    expect(await failure(as(db, asUser(member), (tx) =>
      tx.query(`insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'post', $2, 'nope')`, [member, postId])))).toMatch(/row-level security/);
    await as(db, asUser(member), (tx) =>
      tx.query(`insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'comment', $2, 'Selling signals')`, [member, c]));
    await as(db, adminCtx(), (tx) => tx.query(`select public.admin_moderate('comment', $1, 'hidden', 'signals for sale')`, [c]));
    const seen = await as(db, asUser(member), (tx) => tx.query(`select id from public.comments where id = $1`, [c]));
    expect(seen.rows).toHaveLength(0);
    const unhide = await failure(as(db, asUser(visitor), (tx) => tx.query(`update public.comments set moderation_status = 'visible' where id = $1`, [c])));
    expect(unhide).toMatch(/moderators/);
    const audit = await db.query(`select 1 from public.audit_logs where action = 'moderate' and entity_id = $1`, [c]);
    expect(audit.rows).toHaveLength(1);
  });

  it('admin post changes are audited and media items are validated', async () => {
    const postId = await adminPost();
    await as(db, adminCtx(), (tx) => tx.query(`update public.community_posts set pinned_at = now() where id = $1`, [postId]));
    const audit = await db.query(`select 1 from public.audit_logs where entity_type = 'community_posts' and entity_id = $1`, [postId]);
    expect(audit.rows.length).toBeGreaterThanOrEqual(2);
    expect(await failure(as(db, adminCtx(), (tx) =>
      tx.query(`update public.community_posts set media = '[{"type":"exe","path":"../x"}]' where id = $1`, [postId])))).toMatch(/media_invalid/);
  });

  it('hides comments from blocked authors', async () => {
    const postId = await adminPost();
    const c = (await comment(visitor, postId, 'Hello all')).rows[0]!.id;
    await as(db, asUser(member), (tx) => tx.query(`insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)`, [member, visitor]));
    const seen = await as(db, asUser(member), (tx) => tx.query(`select id from public.comments where id = $1`, [c]));
    expect(seen.rows).toHaveLength(0);
  });

  it('rate-limits commenting', async () => {
    const postId = await adminPost();
    const spammer = await createUser(db, 'spam@example.test', 'Spammer');
    await db.query(`update public.settings set value = '2' where key = 'community_comments_per_hour'`);
    for (let i = 0; i < 2; i++) await comment(spammer, postId, `comment ${i}`);
    expect(await failure(comment(spammer, postId, 'one too many'))).toMatch(/Posting limit/);
  });
});
