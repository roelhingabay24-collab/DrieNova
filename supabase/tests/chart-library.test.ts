import { beforeEach, describe, expect, it } from 'vitest';
import { CHART_SETUPS, CHART_TIMEFRAMES } from '../../packages/shared/src/types';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

// SYNTHETIC TEST DATA: fake users, plan and charts.
let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let admin: string;
let member: string;   // active membership
let visitor: string;  // signed in, no membership

const adminCtx = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });
const user = (uid: string) => ({ role: 'authenticated' as const, uid });

async function addChart(opts: { publish?: string; path?: string } = {}) {
  const { rows } = await as(db, adminCtx(), (tx) => tx.query<{ id: string }>(
    `insert into public.chart_library (title, symbol, timeframe, setup, note, image_path, published_at, created_by)
     values ('EUR/USD liquidity sweep', 'EUR/USD', '1H', 'reversal', 'Watch the reclaim.', $1, ${opts.publish ?? 'now()'}, $2) returning id`,
    [opts.path ?? 'library/sweep.webp', admin]));
  return rows[0]!.id;
}
const listed = async (uid: string, id: string) =>
  (await as(db, user(uid), (tx) => tx.query(`select id from public.chart_library where id = $1`, [id]))).rows.length;
const canView = async (uid: string, id: string) =>
  (await as(db, user(uid), (tx) => tx.query<{ ok: boolean }>(`select public.can_view_chart(c) as ok from public.chart_library c where c.id = $1`, [id]))).rows[0]?.ok;
const signed = async (uid: string, id: string) =>
  (await as(db, user(uid), (tx) => tx.query<{ bucket: string; object_path: string }>(`select * from public.authorize_media('library_chart', $1)`, [id]))).rows;

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin, 'owner');
  member = await createUser(db, 'member@example.test', 'Member');
  visitor = await createUser(db, 'visitor@example.test', 'Visitor');
  await db.query(`insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
                  values ($1, $2, now() - interval '1 day', now() + interval '20 days', $3, 'test')`, [member, ids.planId, admin]);
});

describe('chart library access', () => {
  it('lets members open published charts; accounts without a membership see them locked', async () => {
    const chart = await addChart();
    expect(await listed(member, chart)).toBe(1);
    expect(await canView(member, chart)).toBe(true);
    expect(await signed(member, chart)).toEqual([{ bucket: 'chart-library', object_path: 'library/sweep.webp', media_type: 'image' }]);

    expect(await listed(visitor, chart)).toBe(1);
    expect(await canView(visitor, chart)).toBe(false);
    expect(await signed(visitor, chart)).toHaveLength(0);
  });

  it('locks the image when the membership ends', async () => {
    const chart = await addChart();
    await db.query(`update public.memberships set starts_at = now() - interval '40 days', ends_at = now() - interval '1 day' where user_id = $1`, [member]);
    expect(await canView(member, chart)).toBe(false);
    expect(await signed(member, chart)).toHaveLength(0);
  });

  it('hides drafts and scheduled charts from members but not from admins', async () => {
    const draft = await addChart({ publish: 'null' });
    const later = await addChart({ publish: "now() + interval '1 day'" });
    expect(await listed(member, draft)).toBe(0);
    expect(await listed(member, later)).toBe(0);
    expect(await signed(member, later)).toHaveLength(0);
    const seen = await as(db, adminCtx(), (tx) => tx.query(`select id from public.chart_library where id = any($1::uuid[])`, [[draft, later]]));
    expect(seen.rows).toHaveLength(2);
    expect((await as(db, adminCtx(), (tx) => tx.query(`select * from public.authorize_media('library_chart', $1)`, [draft]))).rows).toHaveLength(1);
  });

  it('refuses anonymous visitors and suspended accounts', async () => {
    const chart = await addChart();
    const anon = await as(db, { role: 'anon' }, (tx) => tx.query(`select * from public.authorize_media('library_chart', $1)`, [chart]));
    expect(anon.rows).toHaveLength(0);
    expect(await failure(as(db, { role: 'anon' }, (tx) => tx.query(`select id from public.chart_library`)))).toMatch(/permission denied/);
    await db.query(`update public.profiles set status = 'suspended' where id = $1`, [member]);
    expect(await listed(member, chart)).toBe(0);
    expect(await signed(member, chart)).toHaveLength(0);
  });
});

describe('chart library writes', () => {
  it('only admins with a verified MFA session can add, edit and delete charts', async () => {
    const insert = (uid: string, aal: 'aal1' | 'aal2' = 'aal1') => as(db, { role: 'authenticated', uid, aal }, (tx) => tx.query(
      `insert into public.chart_library (title, symbol, timeframe, setup, image_path, published_at, created_by)
       values ('Breakout retest', 'BTCUSDT', '4H', 'breakout', 'library/x.png', now(), $1)`, [uid]));
    expect(await failure(insert(member))).toMatch(/row-level security/);
    expect(await failure(insert(admin, 'aal1'))).toMatch(/row-level security/);
    await insert(admin, 'aal2');

    const chart = await addChart();
    const edited = await as(db, user(member), (tx) => tx.query(`update public.chart_library set title = 'Hijacked' where id = $1 returning id`, [chart]));
    expect(edited.rows).toHaveLength(0);
    const removed = await as(db, user(member), (tx) => tx.query(`delete from public.chart_library where id = $1 returning id`, [chart]));
    expect(removed.rows).toHaveLength(0);
    const adminEdit = await as(db, adminCtx(), (tx) => tx.query(`update public.chart_library set title = 'Clean retest' where id = $1 returning id`, [chart]));
    expect(adminEdit.rows).toHaveLength(1);
  });

  it('rejects bad symbols, timeframes and storage paths', async () => {
    const bad = (row: { symbol?: string; timeframe?: string; path?: string }) => failure(as(db, adminCtx(), (tx) => tx.query(
      `insert into public.chart_library (title, symbol, timeframe, setup, image_path, created_by)
       values ('Valid title', $1, $2, 'trend', $3, $4)`, [row.symbol ?? 'EURUSD', row.timeframe ?? '1H', row.path ?? 'library/a.png', admin])));
    expect(await bad({ symbol: 'eur usd' })).toMatch(/check constraint/);
    expect(await bad({ timeframe: '2H' })).toMatch(/check constraint/);
    expect(await bad({ path: 'videos/a.png' })).toMatch(/check constraint/);
  });

  it('accepts every timeframe and setup the app offers', async () => {
    for (const [i, tf] of CHART_TIMEFRAMES.entries()) {
      const setup = CHART_SETUPS[i % CHART_SETUPS.length]!.value;
      await as(db, adminCtx(), (tx) => tx.query(
        `insert into public.chart_library (title, symbol, timeframe, setup, image_path, created_by) values ('Sync check', 'EURUSD', $1, $2::public.chart_setup, 'library/s.png', $3)`,
        [tf, setup, admin]));
    }
    const { rows } = await db.query<{ n: number }>(`select count(distinct setup)::int as n from public.chart_library`);
    expect(rows[0]!.n).toBe(CHART_SETUPS.length);
  });

  it('records every change in the audit log', async () => {
    const chart = await addChart();
    const audit = await db.query(`select action from public.audit_logs where entity_type = 'chart_library' and entity_id = $1::text`, [chart]);
    expect(audit.rows.length).toBeGreaterThan(0);
  });
});
