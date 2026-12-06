import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let alice: string;
let admin: string;
const service = { role: 'service_role' as const };

type Quote = { order_id: string; total_minor: number; discount_minor: number; subtotal_minor: number };

async function checkout(uid: string, kind: 'course' | 'plan', productId: string, code: string | null = null): Promise<Quote> {
  const { rows } = await as(db, service, (tx) =>
    tx.query<{ q: Quote }>(`select public.create_checkout_order($1, $2, $3, $4) as q`, [uid, kind, productId, code]));
  return rows[0]!.q;
}

async function event(id: string, status: string, order: Quote | null, opts: { amount?: number; currency?: string; checkout?: string } = {}) {
  const { rows } = await as(db, service, (tx) =>
    tx.query<{ r: { outcome: string } }>(
      `select public.apply_payment_event($1, 'test.event', $2, $3, $4, null, $5, $6, false) as r`,
      [id, status, order?.order_id ?? null, opts.checkout ?? null, opts.amount ?? order?.total_minor ?? 0, opts.currency ?? 'PHP']));
  return rows[0]!.r.outcome;
}

const canWatch = async (uid: string) =>
  (await as(db, { role: 'authenticated', uid }, (tx) =>
    tx.query(`select * from public.authorize_media('lesson', $1)`, [ids.paidLessonId]))).rows.length === 1;

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  alice = await createUser(db, 'alice@example.test', 'Alice');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
});

describe('checkout pricing', () => {
  it('snapshots the server price and creates a pending order that grants nothing', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    expect(q).toMatchObject({ subtotal_minor: 149900, discount_minor: 0, total_minor: 149900 });
    expect(await canWatch(alice)).toBe(false);
    // later price changes do not alter the snapshot
    await db.query(`update public.courses set price_minor = 1 where id = $1`, [ids.courseId]);
    const { rows } = await db.query<{ total_minor: number }>(`select total_minor from public.orders where id = $1`, [q.order_id]);
    expect(rows[0]!.total_minor).toBe(149900);
  });

  it('rejects unpublished products', async () => {
    expect(await failure(checkout(alice, 'course', ids.draftCourseId))).toMatch(/product_unavailable/);
  });

  it('applies a percentage code and never produces a negative total', async () => {
    await db.query(`insert into public.promotions (code, label, enabled, discount_type, discount_value) values ('LAUNCH20', 'Launch', true, 'percent', 20)`);
    const q = await checkout(alice, 'course', ids.courseId, ' launch20 ');
    expect(q.discount_minor).toBe(29980);
    expect(q.total_minor).toBe(119920);

    await db.query(`insert into public.promotions (code, label, enabled, discount_type, discount_value) values ('HUGE', 'Huge', true, 'fixed', 99999999)`);
    expect(await failure(checkout(alice, 'course', ids.courseId, 'HUGE'))).toMatch(/total_below_minimum/);
  });

  it('rejects disabled, expired, out-of-scope and unknown codes', async () => {
    await db.exec(`
      insert into public.promotions (code, label, enabled, discount_type, discount_value) values ('OFF', 'Off', false, 'fixed', 100);
      insert into public.promotions (code, label, enabled, discount_type, discount_value, starts_at, ends_at)
        values ('OLD', 'Old', true, 'fixed', 100, now() - interval '10 days', now() - interval '1 day');
      insert into public.promotions (code, label, enabled, discount_type, discount_value, scope, scope_product_id)
        values ('PLANONLY', 'Plan only', true, 'fixed', 100, 'plan', '${ids.planId}');`);
    for (const code of ['OFF', 'OLD', 'PLANONLY', 'NOPE']) {
      expect(await failure(checkout(alice, 'course', ids.courseId, code))).toMatch(/promo_invalid/);
    }
  });

  it('enforces the redemption cap across reservations and releases expired ones', async () => {
    await db.query(`insert into public.promotions (code, label, enabled, discount_type, discount_value, max_redemptions) values ('ONE', 'One', true, 'fixed', 1000, 1)`);
    const bob = await createUser(db, 'bob@example.test', 'Bob');
    await checkout(alice, 'course', ids.courseId, 'ONE');
    expect(await failure(checkout(bob, 'course', ids.courseId, 'ONE'))).toMatch(/promo_exhausted/);
    // the reservation lapses (abandoned checkout) -> capacity returns without any job running
    await db.query(`update public.promotion_redemptions set reserved_until = now() - interval '1 minute'`);
    const q = await checkout(bob, 'course', ids.courseId, 'ONE');
    expect(q.discount_minor).toBe(1000);
  });

  it('does not stack: an explicit code replaces the automatic promotion', async () => {
    await db.exec(`
      insert into public.promotions (label, enabled, discount_type, discount_value) values ('Auto', true, 'percent', 10);
      insert into public.promotions (code, label, enabled, discount_type, discount_value) values ('FIXED5', 'Code', true, 'fixed', 500);`);
    expect((await checkout(alice, 'course', ids.courseId)).discount_minor).toBe(14990);
    expect((await checkout(alice, 'course', ids.courseId, 'FIXED5')).discount_minor).toBe(500);
  });
});

describe('payment events', () => {
  it('grants exactly once for duplicate and repeated paid events', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    expect(await event('evt_1', 'paid', q)).toBe('granted');
    expect(await event('evt_1', 'paid', q)).toBe('duplicate');
    expect(await event('evt_2', 'paid', q)).toBe('already_paid');
    const { rows } = await db.query(`select * from public.entitlements where user_id = $1`, [alice]);
    expect(rows).toHaveLength(1);
    expect(await canWatch(alice)).toBe(true);
  });

  it('refuses to grant when amount or currency differ from the order', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    expect(await event('evt_a', 'paid', q, { amount: 100 })).toBe('amount_mismatch');
    expect(await event('evt_b', 'paid', q, { currency: 'USD' })).toBe('amount_mismatch');
    expect(await canWatch(alice)).toBe(false);
  });

  it('refuses events whose checkout id does not match the order', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    await as(db, service, (tx) => tx.query(`select public.attach_checkout_session($1, 'cs_real')`, [q.order_id]));
    expect(await event('evt_c', 'paid', q, { checkout: 'cs_other' })).toBe('checkout_mismatch');
    expect(await canWatch(alice)).toBe(false);
  });

  it('records unknown orders without granting', async () => {
    expect(await event('evt_u', 'paid', null, { amount: 100 })).toBe('unknown_order');
  });

  it('revokes access on full refund and ignores a late paid event afterwards', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    await event('evt_p', 'paid', q);
    expect(await event('evt_r', 'refunded', q)).toBe('revoked_refund');
    expect(await canWatch(alice)).toBe(false);
    expect(await event('evt_p2', 'paid', q)).toBe('ignored_terminal');
    expect(await canWatch(alice)).toBe(false);
  });

  it('flags partial refunds for review without revoking', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    await event('evt_p', 'paid', q);
    expect(await event('evt_pr', 'refunded', q, { amount: 1000 })).toBe('partial_refund_needs_review');
    expect(await canWatch(alice)).toBe(true);
  });

  it('handles a refund arriving before the paid event (out of order)', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    expect(await event('evt_r', 'refunded', q)).toBe('revoked_refund');
    expect(await event('evt_p', 'paid', q)).toBe('ignored_terminal');
    expect(await canWatch(alice)).toBe(false);
  });

  it('honours a payment that lands after the order expired', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    await db.query(`update public.orders set expires_at = now() - interval '1 minute' where id = $1`, [q.order_id]);
    const expired = await as(db, service, (tx) => tx.query('select * from public.expire_stale_orders()'));
    expect(expired.rows).toHaveLength(1);
    expect(await event('evt_late', 'paid', q)).toBe('granted');
    expect(await canWatch(alice)).toBe(true);
  });

  it('commits a promotion redemption on payment and releases it on failure', async () => {
    await db.query(`insert into public.promotions (code, label, enabled, discount_type, discount_value) values ('SAVE', 'Save', true, 'fixed', 500)`);
    const q1 = await checkout(alice, 'course', ids.courseId, 'SAVE');
    expect(await event('evt_f', 'failed', q1)).toBe('marked_failed');
    const released = await db.query<{ state: string }>(`select state from public.promotion_redemptions where order_id = $1`, [q1.order_id]);
    expect(released.rows[0]!.state).toBe('released');

    const q2 = await checkout(alice, 'course', ids.courseId, 'SAVE');
    await event('evt_ok', 'paid', q2);
    const committed = await db.query<{ state: string }>(`select state from public.promotion_redemptions where order_id = $1`, [q2.order_id]);
    expect(committed.rows[0]!.state).toBe('committed');
  });

  it('prevents buying a course the member already owns', async () => {
    const q = await checkout(alice, 'course', ids.courseId);
    await event('evt_own', 'paid', q);
    expect(await failure(checkout(alice, 'course', ids.courseId))).toMatch(/already_owned/);
  });
});

describe('memberships', () => {
  it('renews from the end of the current period instead of overlapping', async () => {
    const q1 = await checkout(alice, 'plan', ids.planId);
    await event('evt_m1', 'paid', q1);
    const q2 = await checkout(alice, 'plan', ids.planId);
    await event('evt_m2', 'paid', q2);
    const { rows } = await db.query<{ starts_at: Date; ends_at: Date }>(
      `select starts_at, ends_at from public.memberships where user_id = $1 order by starts_at`, [alice]);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.starts_at.getTime()).toBe(rows[0]!.ends_at.getTime());
    const days = (rows[1]!.ends_at.getTime() - rows[0]!.starts_at.getTime()) / 86_400_000;
    expect(days).toBe(60);
  });

  it('grants plan courses only while the membership is valid', async () => {
    await db.query(`insert into public.plan_courses (plan_id, course_id) values ($1, $2)`, [ids.planId, ids.courseId]);
    const q = await checkout(alice, 'plan', ids.planId);
    await event('evt_m', 'paid', q);
    expect(await canWatch(alice)).toBe(true);
    await db.query(`update public.memberships set starts_at = now() - interval '40 days', ends_at = now() - interval '10 days' where user_id = $1`, [alice]);
    expect(await canWatch(alice)).toBe(false);
  });
});

describe('manual grants', () => {
  it('requires an MFA admin and a reason, and audits the grant', async () => {
    const noMfa = await failure(as(db, { role: 'authenticated', uid: admin, aal: 'aal1' }, (tx) =>
      tx.query(`select public.admin_grant_access($1, 'course', $2, 'comp access for support case')`, [alice, ids.courseId])));
    expect(noMfa).toMatch(/forbidden/);
    const noReason = await failure(as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
      tx.query(`select public.admin_grant_access($1, 'course', $2, '')`, [alice, ids.courseId])));
    expect(noReason).toMatch(/reason_required/);

    await as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
      tx.query(`select public.admin_grant_access($1, 'course', $2, 'comp access for support case')`, [alice, ids.courseId]));
    expect(await canWatch(alice)).toBe(true);
    const audit = await db.query<{ reason: string; actor_id: string }>(
      `select reason, actor_id from public.audit_logs where entity_type = 'entitlements' order by id desc limit 1`);
    expect(audit.rows[0]).toEqual({ reason: 'comp access for support case', actor_id: admin });
  });
});
