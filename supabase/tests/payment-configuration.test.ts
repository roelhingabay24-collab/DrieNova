import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Db } from './harness';

// SYNTHETIC TEST DATA: fake accounts, references and receipt hashes.
let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let alice: string;
let admin: string;
let account: string;

const member = (uid: string) => ({ role: 'authenticated' as const, uid });
const adminMfa = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });
const hash = (n: number) => n.toString(16).padStart(64, '0');

async function start(uid: string) {
  const { rows } = await as(db, member(uid), (tx) =>
    tx.query<{ q: { order_id: string; total_minor: number } }>(`select public.start_bank_transfer('course', $1, null) as q`, [ids.courseId]));
  return rows[0]!.q;
}

async function submit(uid: string, o: { order_id: string; total_minor: number }, opts: { ref?: string; hash?: string; remarks?: string | null; meta?: Record<string, unknown> } = {}) {
  const path = `${uid}/${o.order_id}/r-${Math.random().toString(36).slice(2, 8)}.jpg`;
  await as(db, member(uid), (tx) => tx.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ('payment-receipts', $1, $2, $3)`,
    [path, uid, opts.meta ? JSON.stringify(opts.meta) : null]));
  const { rows } = await as(db, member(uid), (tx) =>
    tx.query<{ id: string }>(`select public.submit_payment_proof($1, $2, $3, $4, current_date, $5, $6, $7) as id`,
      [o.order_id, account, opts.ref ?? 'GC-0001', o.total_minor, path, opts.hash ?? hash(1), opts.remarks ?? null]));
  return rows[0]!.id;
}

const snapshotOf = async (id: string, uid = alice) =>
  (await as(db, member(uid), (tx) => tx.query<{ s: Record<string, string>; remarks: string | null }>(
    `select account_snapshot as s, remarks from public.payment_submissions where id = $1`, [id]))).rows[0]!;

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  alice = await createUser(db, 'alice@example.test', 'Alice');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
  const acc = await as(db, adminMfa(), (tx) => tx.query<{ id: string }>(
    `insert into public.payment_accounts (kind, label, account_name, account_number, qr_path, logo_path, enabled)
     values ('ewallet', 'GCash', 'DrieNova Test', '0917 000 0000', 'payment-qr/one.png', 'payment-logos/gcash.png', true) returning id`));
  account = acc.rows[0]!.id;
});

describe('payment method configuration', () => {
  it('admins set a logo; paths outside payment-logos/ are refused', async () => {
    expect(await failure(as(db, adminMfa(), (tx) =>
      tx.query(`update public.payment_accounts set logo_path = '../secret.png' where id = $1`, [account])))).toMatch(/check constraint/);
    const ok = await as(db, adminMfa(), (tx) => tx.query(`update public.payment_accounts set logo_path = 'payment-logos/new.webp' where id = $1`, [account]));
    expect(ok.affectedRows).toBe(1);
  });

  it('members cannot change a logo or QR', async () => {
    const upd = await as(db, member(alice), (tx) => tx.query(`update public.payment_accounts set logo_path = 'payment-logos/x.png', qr_path = null where id = $1`, [account]));
    expect(upd.affectedRows).toBe(0);
  });

  it('every change is kept as configuration history that only staff can read', async () => {
    await as(db, adminMfa(), (tx) => tx.query(`update public.payment_accounts set account_number = '0917 111 1111', qr_path = null where id = $1`, [account]));
    const history = await as(db, adminMfa(), (tx) => tx.query<{ action: string; changes: Record<string, { from: unknown; to: unknown }> }>(
      `select action, changes from public.audit_logs where entity_type = 'payment_accounts' and entity_id = $1 order by id`, [account]));
    expect(history.rows.map((r) => r.action)).toEqual(['insert', 'update']);
    expect(history.rows[1]!.changes.account_number).toEqual({ from: '0917 000 0000', to: '0917 111 1111' });
    expect(history.rows[1]!.changes.qr_path).toEqual({ from: 'payment-qr/one.png', to: null });
    const seen = await as(db, member(alice), (tx) => tx.query(`select 1 from public.audit_logs where entity_type = 'payment_accounts'`));
    expect(seen.rows).toHaveLength(0);
  });
});

describe('orders keep the payment details they were paid with', () => {
  it('a proof stores the account as it was; later edits do not change it', async () => {
    const o = await start(alice);
    const id = await submit(alice, o);
    await as(db, adminMfa(), (tx) => tx.query(
      `update public.payment_accounts set label = 'GCash (new)', account_number = '0999 999 9999', qr_path = 'payment-qr/two.png', enabled = false where id = $1`, [account]));
    const { s } = await snapshotOf(id);
    expect(s).toMatchObject({ label: 'GCash', kind: 'ewallet', account_name: 'DrieNova Test', account_number: '0917 000 0000', qr_path: 'payment-qr/one.png', logo_path: 'payment-logos/gcash.png' });
  });

  it('a resubmission after a rejection snapshots the details current at that time', async () => {
    const o = await start(alice);
    const first = await submit(alice, o, { ref: 'GC-1', hash: hash(1) });
    await as(db, adminMfa(), (tx) => tx.query(`select public.admin_review_payment($1, false, 'Reference not found')`, [first]));
    await as(db, adminMfa(), (tx) => tx.query(`update public.payment_accounts set account_number = '0917 222 2222' where id = $1`, [account]));
    const second = await submit(alice, o, { ref: 'GC-2', hash: hash(2) });
    expect((await snapshotOf(first)).s.account_number).toBe('0917 000 0000');
    expect((await snapshotOf(second)).s.account_number).toBe('0917 222 2222');
  });

  it('evidence cannot be altered after it is sent, even by the table owner; review still works', async () => {
    const o = await start(alice);
    const id = await submit(alice, o);
    // db.query runs as the owner, which bypasses grants and RLS: only the trigger stands in the way.
    expect(await failure(db.query(`update public.payment_submissions set amount_minor = 1 where id = $1`, [id]))).toMatch(/evidence_immutable/);
    expect(await failure(db.query(`update public.payment_submissions set account_snapshot = '{"account_number":"x","account_name":"y"}' where id = $1`, [id]))).toMatch(/evidence_immutable/);
    expect(await failure(as(db, adminMfa(), (tx) =>
      tx.query(`update public.payment_submissions set reference_number = 'EDITED' where id = $1`, [id])))).toMatch(/permission denied/);
    await as(db, adminMfa(), (tx) => tx.query(`select public.admin_review_payment($1, true, 'Matched on the GCash history')`, [id]));
    const order = await as(db, adminMfa(), (tx) => tx.query<{ status: string }>(`select status from public.orders where id = $1`, [o.order_id]));
    expect(order.rows[0]!.status).toBe('paid');
  });
});

describe('remarks', () => {
  it('optional remarks are trimmed and stored; blank becomes null; over 500 characters is refused', async () => {
    const o = await start(alice);
    const id = await submit(alice, o, { remarks: '  Sent 3:15 PM via InstaPay  ' });
    expect((await snapshotOf(id)).remarks).toBe('Sent 3:15 PM via InstaPay');
    await as(db, adminMfa(), (tx) => tx.query(`select public.admin_review_payment($1, false, 'Wrong reference given')`, [id]));
    const blank = await submit(alice, o, { ref: 'GC-9', hash: hash(9), remarks: '   ' });
    expect((await snapshotOf(blank)).remarks).toBeNull();
    await as(db, adminMfa(), (tx) => tx.query(`select public.admin_review_payment($1, false, 'Wrong reference given')`, [blank]));
    expect(await failure(submit(alice, o, { ref: 'GC-10', hash: hash(10), remarks: 'x'.repeat(501) }))).toMatch(/remarks_too_long/);
  });
});

describe('checkout guidance', () => {
  it('signed-in buyers read the window, approval time and note; signed-out visitors cannot', async () => {
    const { rows } = await as(db, member(alice), (tx) => tx.query<{ g: { order_ttl_hours: number; review_eta: string; checkout_note: string } }>(`select public.payment_guidance() as g`));
    expect(rows[0]!.g).toMatchObject({ order_ttl_hours: 72, review_eta: 'Within 1 business day' });
    expect(rows[0]!.g.checkout_note.length).toBeGreaterThan(10);
    expect(await failure(as(db, { role: 'anon' }, (tx) => tx.query(`select public.payment_guidance()`)))).toMatch(/permission denied/);
  });

  it('admins change the text without code; values are validated', async () => {
    await as(db, adminMfa(), (tx) => tx.query(`update public.settings set value = '"  Within 2 business days "' where key = 'payment_review_eta'`));
    const { rows } = await as(db, member(alice), (tx) => tx.query<{ g: { review_eta: string } }>(`select public.payment_guidance() as g`));
    expect(rows[0]!.g.review_eta).toBe('Within 2 business days');
    expect(await failure(as(db, adminMfa(), (tx) => tx.query(`update public.settings set value = '5' where key = 'payment_review_eta'`)))).toMatch(/must be text/);
    expect(await failure(as(db, adminMfa(), (tx) => tx.query(`update public.settings set value = to_jsonb(repeat('x', 61)) where key = 'payment_review_eta'`)))).toMatch(/3 to 60 characters/);
    expect(await failure(as(db, member(alice), (tx) => tx.query(`update public.settings set value = '"Free!"' where key = 'payment_review_eta' returning key`).then((r) => {
      if (r.rows.length === 0) throw new Error('row-level security: no rows changed'); })))).toMatch(/row-level security|permission denied/);
  });
});

describe('receipt size and type (1 MB limit)', () => {
  it('the receipts bucket refuses files over 1 MB', async () => {
    const { rows } = await db.query<{ file_size_limit: string }>(`select file_size_limit from storage.buckets where id = 'payment-receipts'`);
    expect(Number(rows[0]!.file_size_limit)).toBe(1048576);
  });

  it('accepts a receipt of exactly 1 MB in an allowed type', async () => {
    const o = await start(alice);
    expect(await submit(alice, o, { meta: { size: 1048576, mimetype: 'image/webp' } })).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('refuses a receipt over 1 MB, even one uploaded before the limit changed', async () => {
    const o = await start(alice);
    expect(await failure(submit(alice, o, { meta: { size: 1048577, mimetype: 'image/jpeg' } }))).toMatch(/receipt_too_large/);
  });

  it('refuses a file type outside PNG, JPG, WebP and PDF', async () => {
    const o = await start(alice);
    expect(await failure(submit(alice, o, { meta: { size: 2000, mimetype: 'image/svg+xml' } }))).toMatch(/receipt_type_invalid/);
  });

  it('a refused receipt creates no submission, so the order stays open for a new upload', async () => {
    const o = await start(alice);
    await failure(submit(alice, o, { meta: { size: 5_000_000, mimetype: 'image/png' } }));
    const { rows } = await as(db, member(alice), (tx) => tx.query(`select 1 from public.payment_submissions where order_id = $1`, [o.order_id]));
    expect(rows).toHaveLength(0);
    expect(await submit(alice, o, { meta: { size: 300_000, mimetype: 'image/png' } })).toBeTruthy();
  });
});
