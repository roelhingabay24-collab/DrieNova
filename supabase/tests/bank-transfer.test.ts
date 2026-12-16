import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

// SYNTHETIC TEST DATA: fake accounts, references and receipt hashes.
let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let alice: string;
let bob: string;
let admin: string;
let account: string;

const member = (uid: string) => ({ role: 'authenticated' as const, uid });
const adminMfa = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });
const hash = (n: number) => n.toString(16).padStart(64, '0');

type Started = { order_id: string; total_minor: number; payment_code: string; expires_at: string };

async function start(uid: string, kind: 'course' | 'plan', productId: string, code: string | null = null): Promise<Started> {
  const { rows } = await as(db, member(uid), (tx) =>
    tx.query<{ q: Started }>(`select public.start_bank_transfer($1, $2, $3) as q`, [kind, productId, code]));
  return rows[0]!.q;
}

/** Uploads a receipt object the way the browser does: into the member's own folder. */
async function upload(uid: string, orderId: string, file = 'receipt.jpg') {
  const name = `${uid}/${orderId}/${file}`;
  await as(db, member(uid), (tx) => tx.query(`insert into storage.objects (bucket_id, name, owner) values ('payment-receipts', $1, $2)`, [name, uid]));
  return name;
}

async function submit(uid: string, o: Started, opts: { ref?: string; amount?: number; hash?: string; path?: string; accountId?: string; paidOn?: string } = {}) {
  const path = opts.path ?? await upload(uid, o.order_id, `r-${Math.random().toString(36).slice(2, 8)}.jpg`);
  const { rows } = await as(db, member(uid), (tx) =>
    tx.query<{ id: string }>(`select public.submit_payment_proof($1, $2, $3, $4, $5::date, $6, $7) as id`,
      [o.order_id, opts.accountId ?? account, opts.ref ?? 'BDO-778812', opts.amount ?? o.total_minor,
       opts.paidOn ?? new Date().toISOString().slice(0, 10), path, opts.hash ?? hash(1)]));
  return rows[0]!.id;
}

async function review(submissionId: string, approve: boolean, note = 'Matched on the bank statement') {
  const { rows } = await as(db, adminMfa(), (tx) =>
    tx.query<{ r: { outcome: string } }>(`select public.admin_review_payment($1, $2, $3) as r`, [submissionId, approve, note]));
  return rows[0]!.r.outcome;
}

const canWatch = async (uid: string) =>
  (await as(db, member(uid), (tx) => tx.query(`select * from public.authorize_media('lesson', $1)`, [ids.paidLessonId]))).rows.length === 1;

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  alice = await createUser(db, 'alice@example.test', 'Alice');
  bob = await createUser(db, 'bob@example.test', 'Bob');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
  const acc = await as(db, adminMfa(), (tx) => tx.query<{ id: string }>(
    `insert into public.payment_accounts (kind, label, account_name, account_number, enabled) values ('bank', 'BDO Savings', 'DrieNova Test', '000123456789', true) returning id`));
  account = acc.rows[0]!.id;
});

describe('bank accounts', () => {
  it('members see enabled accounts only and cannot edit them', async () => {
    await as(db, adminMfa(), (tx) => tx.query(`insert into public.payment_accounts (label, account_name, account_number) values ('Hidden', 'Hidden account', '9999')`));
    const seen = await as(db, member(alice), (tx) => tx.query<{ label: string }>(`select label from public.payment_accounts`));
    expect(seen.rows.map((r) => r.label)).toEqual(['BDO Savings']);
    expect(await failure(as(db, member(alice), (tx) =>
      tx.query(`insert into public.payment_accounts (label, account_name, account_number) values ('Mine', 'Me', '1234')`)))).toMatch(/row-level security/);
    const upd = await as(db, member(alice), (tx) => tx.query(`update public.payment_accounts set account_number = '1111' where id = $1`, [account]));
    expect(upd.affectedRows).toBe(0);
  });

  it('an admin without two-step verification cannot add accounts', async () => {
    expect(await failure(as(db, member(admin), (tx) =>
      tx.query(`insert into public.payment_accounts (label, account_name, account_number) values ('Mine', 'Me', '1234')`)))).toMatch(/row-level security/);
  });
});

describe('starting a bank transfer', () => {
  it('creates a pending manual order with a payment code and a longer window, granting nothing', async () => {
    const o = await start(alice, 'course', ids.courseId);
    expect(o.total_minor).toBe(149900);
    expect(o.payment_code).toMatch(/^DN-[0-9A-F]{8}$/);
    const { rows } = await db.query<{ provider: string; status: string; hours: number }>(
      `select provider, status, extract(epoch from expires_at - now()) / 3600 as hours from public.orders where id = $1`, [o.order_id]);
    expect(rows[0]).toMatchObject({ provider: 'manual', status: 'pending' });
    expect(Number(rows[0]!.hours)).toBeGreaterThan(71);
    expect(await canWatch(alice)).toBe(false);
  });

  it('requires a signed-in caller', async () => {
    expect(await failure(as(db, { role: 'anon' }, (tx) =>
      tx.query(`select public.start_bank_transfer('course', $1, null)`, [ids.courseId])))).toMatch(/permission denied/);
  });

  it('applies promotions exactly like a gateway checkout', async () => {
    await db.query(`insert into public.promotions (code, label, enabled, discount_type, discount_value) values ('LAUNCH20', 'Launch', true, 'percent', 20)`);
    const o = await start(alice, 'course', ids.courseId, 'launch20');
    expect(o.total_minor).toBe(119920);
  });
});

describe('submitting proof of payment', () => {
  it('records a submission for the exact amount', async () => {
    const o = await start(alice, 'course', ids.courseId);
    const id = await submit(alice, o);
    const { rows } = await db.query<{ status: string }>(`select status from public.payment_submissions where id = $1`, [id]);
    expect(rows[0]!.status).toBe('submitted');
  });

  it('rejects a wrong amount, a missing receipt, another member\'s order and a disabled account', async () => {
    const o = await start(alice, 'course', ids.courseId);
    expect(await failure(submit(alice, o, { amount: 100 }))).toMatch(/amount_mismatch/);
    expect(await failure(submit(alice, o, { path: `${alice}/${o.order_id}/never-uploaded.jpg` }))).toMatch(/receipt_missing/);
    const other = await upload(bob, o.order_id);
    expect(await failure(submit(bob, o, { path: other }))).toMatch(/order_not_found/);
    await as(db, adminMfa(), (tx) => tx.query(`update public.payment_accounts set enabled = false where id = $1`, [account]));
    expect(await failure(submit(alice, o))).toMatch(/account_unavailable/);
  });

  it('a member cannot upload into someone else\'s receipt folder', async () => {
    const o = await start(alice, 'course', ids.courseId);
    expect(await failure(as(db, member(bob), (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name) values ('payment-receipts', $1)`, [`${alice}/${o.order_id}/x.jpg`])))).toMatch(/row-level security/);
  });

  it('prevents duplicates: one open proof per order, each reference and each receipt once', async () => {
    const a = await start(alice, 'course', ids.courseId);
    await submit(alice, a, { ref: 'BDO 7788-12', hash: hash(1) });
    expect(await failure(submit(alice, a, { ref: 'OTHER-1', hash: hash(2) }))).toMatch(/proof_already_submitted/);

    const b = await start(bob, 'course', ids.courseId);
    // Same reference written differently is still the same reference.
    expect(await failure(submit(bob, b, { ref: 'bdo778812', hash: hash(3) }))).toMatch(/duplicate_reference/);
    expect(await failure(submit(bob, b, { ref: 'BPI-1', hash: hash(1) }))).toMatch(/duplicate_receipt/);
    await submit(bob, b, { ref: 'BPI-1', hash: hash(4) });
  });

  it('members cannot write submissions directly', async () => {
    const o = await start(alice, 'course', ids.courseId);
    expect(await failure(as(db, member(alice), (tx) => tx.query(
      `insert into public.payment_submissions (order_id, user_id, payment_account_id, reference_number, amount_minor, paid_on, receipt_path, receipt_sha256)
       values ($1, $2, $3, 'X-12345', 149900, current_date, 'x', $4)`, [o.order_id, alice, account, hash(9)])))).toMatch(/permission denied/);
  });
});

describe('admin review', () => {
  it('approval activates the course, marks the order paid and logs the payment and the reason', async () => {
    const o = await start(alice, 'course', ids.courseId);
    const sub = await submit(alice, o);
    expect(await review(sub, true)).toBe('approved');
    expect(await canWatch(alice)).toBe(true);
    const order = await db.query<{ status: string; provider_payment_id: string }>(`select status, provider_payment_id from public.orders where id = $1`, [o.order_id]);
    expect(order.rows[0]).toMatchObject({ status: 'paid', provider_payment_id: `manual:${sub}` });
    const ev = await db.query<{ outcome: string }>(`select outcome from public.payment_events where provider = 'manual' and order_id = $1`, [o.order_id]);
    expect(ev.rows.map((r) => r.outcome)).toEqual(['granted']);
    const audit = await db.query<{ reason: string }>(`select reason from public.audit_logs where entity_type = 'payment_submissions' and action = 'update'`);
    expect(audit.rows[0]!.reason).toBe('Matched on the bank statement');
    expect(await failure(review(sub, true))).toMatch(/already_reviewed/);
  });

  it('approval of a membership uses the plan duration and stacks renewals', async () => {
    await db.query(`update public.plans set duration_days = 90 where id = $1`, [ids.planId]);
    const first = await start(alice, 'plan', ids.planId);
    await review(await submit(alice, first, { ref: 'GC-1', hash: hash(11) }), true);
    const second = await start(alice, 'plan', ids.planId);
    await review(await submit(alice, second, { ref: 'GC-2', hash: hash(12) }), true);
    const { rows } = await db.query<{ days: number }>(
      `select round(extract(epoch from max(ends_at) - min(starts_at)) / 86400) as days from public.memberships where user_id = $1`, [alice]);
    expect(Number(rows[0]!.days)).toBe(180);
  });

  it('a paid membership opens membership videos only after the admin approves the transfer', async () => {
    const video = (await as(db, adminMfa(), (tx) => tx.query<{ id: string }>(
      `insert into public.videos (title, category, access, object_path, publish_at, created_by)
       values ('Members only', 'tutorial', 'membership', 'videos/clip.mp4', now(), $1) returning id`, [admin]))).rows[0]!.id;
    const watch = async () =>
      (await as(db, member(alice), (tx) => tx.query(`select * from public.authorize_media('video', $1)`, [video]))).rows.length === 1;
    const o = await start(alice, 'plan', ids.planId);
    expect(await watch()).toBe(false);
    const sub = await submit(alice, o, { ref: 'GC-VID-1', hash: hash(31) });
    expect(await watch()).toBe(false); // a receipt alone opens nothing
    await review(sub, true);
    expect(await watch()).toBe(true);
    expect(await as(db, member(bob), (tx) => tx.query(`select * from public.authorize_media('video', $1)`, [video])).then((r) => r.rows.length)).toBe(0);
  });

  it('rejection grants nothing and lets the buyer submit a corrected proof', async () => {
    const o = await start(alice, 'course', ids.courseId);
    const sub = await submit(alice, o, { ref: 'TYPO-1', hash: hash(21) });
    expect(await review(sub, false, 'Reference not found on statement')).toBe('rejected');
    expect(await canWatch(alice)).toBe(false);
    await submit(alice, o, { ref: 'TYPO-1', hash: hash(21) }); // the rejected reference and file may be resent
  });

  it('requires an MFA-verified admin and a reason', async () => {
    const o = await start(alice, 'course', ids.courseId);
    const sub = await submit(alice, o);
    expect(await failure(as(db, member(alice), (tx) => tx.query(`select public.admin_review_payment($1, true, 'trust me please')`, [sub])))).toMatch(/forbidden/);
    expect(await failure(as(db, member(admin), (tx) => tx.query(`select public.admin_review_payment($1, true, 'no mfa here')`, [sub])))).toMatch(/forbidden/);
    expect(await failure(review(sub, true, 'ok'))).toMatch(/reason_required/);
  });

  it('an order under review never expires and is not superseded by a new checkout', async () => {
    const o = await start(alice, 'course', ids.courseId);
    await submit(alice, o);
    await db.query(`update public.orders set expires_at = now() - interval '1 day' where id = $1`, [o.order_id]);
    await as(db, { role: 'service_role' }, (tx) => tx.query(`select * from public.expire_stale_orders()`));
    const { rows } = await db.query<{ status: string }>(`select status from public.orders where id = $1`, [o.order_id]);
    expect(rows[0]!.status).toBe('pending');
    expect(await failure(start(alice, 'course', ids.courseId))).toMatch(/payment_under_review/);
  });

  it('members see their own submissions only', async () => {
    const o = await start(alice, 'course', ids.courseId);
    await submit(alice, o);
    const seen = await as(db, member(bob), (tx) => tx.query(`select id from public.payment_submissions`));
    expect(seen.rows).toHaveLength(0);
  });
});

describe('bank transfer only (no payment gateway)', () => {
  it('records new orders and payment events as manual by default', async () => {
    const { rows } = await db.query<{ table_name: string; column_default: string }>(
      `select table_name, column_default from information_schema.columns
        where table_schema = 'public' and column_name = 'provider' and table_name in ('orders', 'payment_events')
        order by table_name`);
    expect(rows).toEqual([
      { table_name: 'orders', column_default: "'manual'::text" },
      { table_name: 'payment_events', column_default: "'manual'::text" },
    ]);
  });

  it('a started order is a manual bank-transfer order', async () => {
    const o = await start(alice, 'course', ids.courseId);
    const { rows } = await db.query<{ provider: string }>(`select provider from public.orders where id = $1`, [o.order_id]);
    expect(rows[0]!.provider).toBe('manual');
  });
});
