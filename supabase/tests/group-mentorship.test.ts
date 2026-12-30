import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, type Db } from './harness';

// SYNTHETIC TEST DATA: fake members, sessions, links and transfer references.
let db: Db;
let ana: string;
let ben: string;
let admin: string;
let account: string;
let receipt = 0;

const LINK = 'https://meet.google.com/abc-defg-hij';
const member = (uid: string) => ({ role: 'authenticated' as const, uid });
const staff = (aal: 'aal1' | 'aal2' = 'aal2') => ({ role: 'authenticated' as const, uid: admin, aal });
const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const one = async <T>(actor: Parameters<typeof as>[1], sql: string, args: unknown[] = []) =>
  (await as(db, actor, (tx) => tx.query<{ v: T }>(sql, args))).rows[0]?.v as T;

interface Opts { id?: string; topic?: string; price?: number; start?: number; length?: number; seats?: number; url?: string | null; request?: string; reason?: string }
const save = (o: Opts = {}, actor = staff()) => one<string>(actor,
  `select public.admin_save_mentorship_session($1,$2,'',$3,$4,$5,$6,$7,$8,$9) as v`,
  [o.id ?? null, o.topic ?? 'Reading charts', o.price ?? 50000, hours(o.start ?? 72), hours((o.start ?? 72) + (o.length ?? 1)), o.seats ?? 2,
    o.url === undefined ? LINK : o.url, o.request ?? null, o.reason ?? 'Opened in a test']);
const book = (uid: string, session: string) => one<string>(member(uid), 'select public.book_mentorship($1) as v', [session]);
const booking = async (order: string) =>
  (await db.query<{ id: string; status: string; session_id: string; moves: number; free_move: boolean }>('select * from public.mentorship_bookings where order_id = $1', [order])).rows[0]!;
const link = (uid: string, session: string) => one<string>(member(uid), 'select public.mentorship_link($1) as v', [session]);
const move = (uid: string, id: string, session: string) => one(member(uid), 'select public.move_mentorship_booking($1,$2) as v', [id, session]);
const cancel = (session: string) => one<number>(staff(), `select public.admin_cancel_mentorship_session($1, 'Mentor is ill') as v`, [session]);
const list = async (uid: string) => (await as(db, member(uid), (tx) => tx.query<{ id: string; seats_left: number }>('select * from public.list_mentorship_sessions()'))).rows;

async function proof(uid: string, order: string) {
  receipt++;
  const total = (await db.query<{ total_minor: number }>('select total_minor from public.orders where id = $1', [order])).rows[0]!.total_minor;
  const path = `${uid}/${order}/r${receipt}.jpg`;
  await as(db, member(uid), (tx) => tx.query(`insert into storage.objects (bucket_id, name, owner) values ('payment-receipts', $1, $2)`, [path, uid]));
  return one<string>(member(uid), 'select public.submit_payment_proof($1,$2,$3,$4,current_date,$5,$6) as v',
    [order, account, `REF-${1000 + receipt}`, total, path, receipt.toString(16).padStart(64, '0')]);
}
const review = (submission: string, approve = true) => one(staff(), 'select public.admin_review_payment($1,$2,$3) as v', [submission, approve, 'Checked the statement']);
async function pay(uid: string, session: string) {
  const order = await book(uid, session);
  await review(await proof(uid, order));
  return order;
}
/** Moves a session in time directly, as if the clock had advanced. */
const shift = (session: string, start: number, end: number) =>
  db.query('update public.mentorship_sessions set starts_at = $2, ends_at = $3 where id = $1', [session, hours(start), hours(end)]);
const lapse = (order: string) => db.query(`update public.orders set expires_at = now() - interval '1 minute' where id = $1`, [order]);
const turn = (on: boolean) => as(db, staff(), (tx) => tx.query(`update public.settings set value = $1::jsonb where key = 'mentorship_for_members'`, [String(on)]));

// Every test starts from the same copy, so the migrations are applied once and not once per test.
let copy: File | Blob;
let shippedValue: boolean;
beforeAll(async () => {
  db = await createDb();
  shippedValue = (await db.query<{ value: boolean }>(`select value from public.settings where key = 'mentorship_for_members'`)).rows[0]!.value;
  ana = await createUser(db, 'ana@example.test', 'Ana');
  ben = await createUser(db, 'ben@example.test', 'Ben');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
  account = (await db.query<{ id: string }>(
    `insert into public.payment_accounts (label, account_name, account_number, enabled) values ('Test bank', 'DrieNova Test', '0001234', true) returning id`)).rows[0]!.id;
  await turn(true);
  copy = await db.dumpDataDir('none');
  await db.close();
});
beforeEach(async () => { db = await PGlite.create({ loadDataDir: copy }); });
afterEach(async () => { await db.close(); });

describe('switch', () => {
  it('starts off, and while off members see and book nothing', async () => {
    expect(shippedValue).toBe(false);
    const s = await save();
    await turn(false);
    expect(await one(member(ana), 'select public.mentorship_available() as v')).toBe(false);
    expect(await list(ana)).toEqual([]);
    expect((await as(db, member(ana), (tx) => tx.query('select id from public.mentorship_sessions'))).rows).toEqual([]);
    expect(await failure(book(ana, s))).toMatch(/mentorship_off/);
    expect(await failure(one(member(ana), `select public.request_mentorship('My topic', $1) as v`, [hours(50)]))).toMatch(/mentorship_off/);
  });

  it('a paid member keeps the seat and the link after it is switched off', async () => {
    const s = await save();
    await pay(ana, s);
    await turn(false);
    await shift(s, 0.1, 1);
    expect(await one(member(ana), 'select public.mentorship_available() as v')).toBe(true);
    expect(await link(ana, s)).toBe(LINK);
  });

  it('accepts only sensible values', async () => {
    const set = (key: string, value: string) => as(db, staff(), (tx) => tx.query('update public.settings set value = $2::jsonb where key = $1', [key, value]));
    expect(await failure(set('mentorship_for_members', '"yes"'))).toMatch(/settings_mentorship_values/);
    for (const bad of ['0', '73', '1.5', '"12"']) expect(await failure(set('mentorship_hold_hours', bad))).toMatch(/settings_mentorship_values/);
    await set('mentorship_hold_hours', '24');
  });
});

describe('staff sets price, times and seats', () => {
  it('needs an admin with two-step verification', async () => {
    for (const actor of [member(ana), staff('aal1')]) {
      expect(await failure(save({}, actor as ReturnType<typeof staff>))).toMatch(/forbidden/);
      expect(await failure(as(db, actor, (tx) => tx.query('select * from public.admin_mentorship_sessions()')))).toMatch(/forbidden/);
    }
    const s = await save();
    expect(await failure(one(member(ana), `select public.admin_cancel_mentorship_session($1, 'Not allowed') as v`, [s]))).toMatch(/forbidden/);
    expect(await failure(as(db, { role: 'anon' }, (tx) => tx.query('select * from public.list_mentorship_sessions()')))).toMatch(/permission denied/);
    expect(await failure(as(db, staff(), (tx) => tx.query('update public.mentorship_sessions set price_minor = 1')))).toMatch(/permission denied/);
  });

  it.each([
    [{ price: 0 }, 'price_invalid'], [{ price: 1999 }, 'price_invalid'], [{ length: 0 }, 'session_time_invalid'], [{ length: -1 }, 'session_time_invalid'],
    [{ length: 9 }, 'session_time_invalid'], [{ start: -5, length: 1 }, 'session_in_past'], [{ seats: 0 }, 'seats_invalid'], [{ topic: ' a ' }, 'topic_invalid'],
    [{ url: 'http://meet.google.com/abc' }, 'link_invalid'], [{ url: 'https://evil.test/meet.google.com/abc' }, 'link_invalid'],
    [{ url: 'https://meet.google.com.evil.test/x' }, 'link_invalid'], [{ url: 'javascript:alert(1)' }, 'link_invalid'], [{ reason: 'no' }, 'reason_required'],
  ] as [Opts, string][])('refuses %j', async (opts, code) => { expect(await failure(save(opts))).toContain(code); });

  it('refuses overlapping sessions and allows back-to-back ones', async () => {
    await save({ start: 72 });
    expect(await failure(save({ start: 72.5 }))).toMatch(/session_overlap/);
    const { rows } = await db.query<{ ends_at: Date }>('select ends_at from public.mentorship_sessions');
    const start = rows[0]!.ends_at;
    await one(staff(), `select public.admin_save_mentorship_session(null,'Next one','',50000,$1,$2,5,null,null,'Opened in a test') as v`, [start, new Date(start.getTime() + 3_600_000)]);
  });

  it('a new price is for new members only, and seats cannot drop below those taken', async () => {
    const s = await save({ seats: 3 });
    const first = await book(ana, s);
    await one(staff(), `select public.admin_save_mentorship_session($1,'Reading charts','',80000,starts_at,ends_at,3,$2,null,'New price') as v from public.mentorship_sessions where id = $1`, [s, LINK]);
    const second = await book(ben, s);
    const totals = await db.query<{ id: string; total_minor: number }>('select id, total_minor from public.orders');
    expect(Object.fromEntries(totals.rows.map((r) => [r.id, r.total_minor]))).toEqual({ [first]: 50000, [second]: 80000 });
    expect(await failure(one(staff(), `select public.admin_save_mentorship_session($1,'Reading charts','',80000,starts_at,ends_at,1,$2,null,'Fewer seats') as v from public.mentorship_sessions where id = $1`, [s, LINK]))).toMatch(/seats_below_taken/);
  });

  it('writes an audit record without the meeting link', async () => {
    await save();
    const { rows } = await db.query<{ action: string; t: string }>(`select action, changes::text as t from public.audit_logs where entity_type like 'mentorship%'`);
    expect(rows.map((r) => r.action).sort()).toEqual(['insert', 'link_set']);
    expect(JSON.stringify(rows)).not.toContain('meet.google.com');
  });
});

describe('seats', () => {
  it('holds a seat at the set price, never more than there are', async () => {
    const s = await save({ seats: 1 });
    const order = await book(ana, s);
    const { rows } = await db.query<{ provider: string; h: number; title_snapshot: string; product_kind: string }>(
      `select o.provider, extract(epoch from o.expires_at - now()) / 3600 as h, i.title_snapshot, i.product_kind from public.orders o join public.order_items i on i.order_id = o.id where o.id = $1`, [order]);
    expect(rows[0]).toMatchObject({ provider: 'manual', product_kind: 'mentorship' });
    expect(Number(rows[0]!.h)).toBeCloseTo(12, 0);
    expect(rows[0]!.title_snapshot).toMatch(/^Group mentorship: Reading charts, /);
    expect((await list(ben))[0]!.seats_left).toBe(0);
    expect(await failure(book(ben, s))).toMatch(/session_full/);
    expect(await failure(book(ana, s))).toMatch(/already_booked/);
  });

  it('gives an unpaid seat back when the time to pay ends, and then refuses late proof', async () => {
    const s = await save({ seats: 1 });
    const order = await book(ana, s);
    await lapse(order);
    expect((await list(ben))[0]!.seats_left).toBe(1);
    expect(await failure(proof(ana, order))).toMatch(/seat_hold_expired/);
    await book(ben, s);
    expect((await booking(order)).status).toBe('released');
    expect(await failure(proof(ana, order))).toMatch(/order_not_pending/);
  });

  it('keeps the seat while proof is being checked, however long that takes', async () => {
    const s = await save({ seats: 1 });
    const order = await book(ana, s);
    const sub = await proof(ana, order);
    await lapse(order);
    await db.query('select * from public.expire_stale_orders()');
    expect(await failure(book(ben, s))).toMatch(/session_full/);
    expect(await failure(one(member(ana), 'select public.release_mentorship_booking($1) as v', [(await booking(order)).id]))).toMatch(/payment_under_review/);
    await review(sub, false);
    await proof(ana, order); // "not received" gives new time to send proof
    expect((await booking(order)).status).toBe('held');
  });

  it('allows one unpaid seat at a time, and giving it up frees both', async () => {
    const a = await save({ start: 72 });
    const b = await save({ start: 96 });
    const order = await book(ana, a);
    expect(await failure(book(ana, b))).toMatch(/booking_in_progress/);
    const id = (await booking(order)).id;
    expect(await failure(one(member(ben), 'select public.release_mentorship_booking($1) as v', [id]))).toMatch(/booking_not_found/);
    await one(member(ana), 'select public.release_mentorship_booking($1) as v', [id]);
    await book(ana, b);
  });

  it('members see only their own bookings and nobody can write them directly', async () => {
    const s = await save();
    await book(ana, s);
    expect((await as(db, member(ben), (tx) => tx.query('select * from public.mentorship_bookings'))).rows).toEqual([]);
    expect(await failure(as(db, member(ana), (tx) => tx.query(`update public.mentorship_bookings set status = 'confirmed'`)))).toMatch(/permission denied/);
  });
});

describe('meeting link', () => {
  it('opens only for a paid member, only from 15 minutes before until the end', async () => {
    const s = await save();
    const order = await book(ana, s);
    await shift(s, 0.1, 1);
    expect(await failure(link(ana, s))).toMatch(/booking_not_found/); // reserved, not paid
    const sub = await proof(ana, order);
    expect(await failure(link(ana, s))).toMatch(/booking_not_found/); // paid, not checked
    await review(sub);
    expect(await link(ana, s)).toBe(LINK);
    expect(await failure(link(ben, s))).toMatch(/booking_not_found/);
    await shift(s, 0.3, 1);
    expect(await failure(link(ana, s))).toMatch(/link_closed/);
    await shift(s, -2, -0.01);
    expect(await failure(link(ana, s))).toMatch(/link_closed/);
  });

  it('is never readable from the tables', async () => {
    const s = await save();
    await pay(ana, s);
    await shift(s, 0.1, 1);
    expect((await as(db, member(ana), (tx) => tx.query('select * from public.mentorship_links'))).rows).toEqual([]);
    expect(JSON.stringify((await as(db, member(ana), (tx) => tx.query('select * from public.mentorship_sessions'))).rows)).not.toContain('meet.google');
  });

  it('says so when staff have not added it, and closes for suspended or refunded members', async () => {
    const s = await save({ url: null });
    const order = await pay(ana, s);
    await shift(s, 0.1, 1);
    expect(await failure(link(ana, s))).toMatch(/link_missing/);
    await db.query('insert into public.mentorship_links values ($1, $2)', [s, LINK]);
    await db.query(`update public.profiles set status = 'suspended' where id = $1`, [ana]);
    expect(await failure(link(ana, s))).toMatch(/account_inactive/);
    await db.query(`update public.profiles set status = 'active' where id = $1`, [ana]);
    await one(staff(), `select public.admin_record_manual_refund($1, 'REFUND-1', 'Member asked for it') as v`, [order]);
    expect((await booking(order)).status).toBe('refunded');
    expect(await failure(link(ana, s))).toMatch(/booking_not_found/);
  });
});

describe('moving and cancelling', () => {
  it('moves once for free, at the same or a lower price, up to 24 hours before', async () => {
    const [a, same, dear, later] = [await save({ start: 72 }), await save({ start: 96 }), await save({ start: 120, price: 90000 }), await save({ start: 144 })];
    const order = await pay(ana, a);
    const id = (await booking(order)).id;
    expect(await failure(move(ben, id, same))).toMatch(/booking_not_found/);
    expect(await failure(move(ana, id, dear))).toMatch(/move_costs_more/);
    await shift(a, 20, 21);
    expect(await failure(move(ana, id, same))).toMatch(/move_too_late/);
    await shift(a, 72, 73);
    await move(ana, id, same);
    expect(await booking(order)).toMatchObject({ session_id: same, status: 'confirmed', moves: 1 });
    expect((await list(ben)).find((r) => r.id === a)!.seats_left).toBe(2);
    expect(await failure(move(ana, id, later))).toMatch(/move_used/);
  });

  it('will not move into a full session or an unpaid booking', async () => {
    const a = await save({ start: 72 });
    const full = await save({ start: 96, seats: 1 });
    await pay(ben, full);
    const paid = await pay(ana, a);
    expect(await failure(move(ana, (await booking(paid)).id, full))).toMatch(/session_full/);
    const s = await save({ start: 120 });
    const held = await book(ana, s);
    expect(await failure(move(ana, (await booking(held)).id, a))).toMatch(/booking_not_found/);
  });

  it('a new time lets paid members move again', async () => {
    const [a, b] = [await save({ start: 72 }), await save({ start: 96 })];
    const order = await pay(ana, a);
    await db.query('update public.mentorship_bookings set moves = 1');
    await save({ id: a, start: 10 });
    await move(ana, (await booking(order)).id, b);
    expect(await booking(order)).toMatchObject({ session_id: b, moves: 1, free_move: false });
    expect((await db.query(`select 1 from public.notifications where user_id = $1 and type = 'mentorship_changed'`, [ana])).rows).toHaveLength(1);
  });

  it('cancelling keeps payments as credit for any session, frees unpaid seats, and waits for payments to check', async () => {
    const [a, dear] = [await save({ start: 72 }), await save({ start: 96, price: 90000 })];
    const paid = await pay(ana, a);
    const unpaid = await book(ben, a);
    const sub = await proof(ben, unpaid);
    expect(await failure(cancel(a))).toMatch(/payments_waiting/);
    await review(sub, false);
    expect(await cancel(a)).toBe(1);
    expect((await booking(unpaid)).status).toBe('released');
    expect((await db.query<{ status: string }>('select status from public.orders where id = $1', [paid])).rows[0]!.status).toBe('paid');
    expect(await failure(book(ana, dear))).toMatch(/credit_available/);
    await move(ana, (await booking(paid)).id, dear);
    expect(await booking(paid)).toMatchObject({ session_id: dear, status: 'confirmed', moves: 0 });
  });

  it('a payment approved after the session ended becomes a credit', async () => {
    const s = await save();
    const order = await book(ana, s);
    const sub = await proof(ana, order);
    await shift(s, -3, -2);
    await review(sub);
    expect((await booking(order)).status).toBe('credit');
  });
});

describe('requests', () => {
  const ask = (uid: string, topic = 'Position size', at = 100) => one<string>(member(uid), 'select public.request_mentorship($1,$2) as v', [topic, hours(at)]);

  it('one waiting request each, private to the member and staff', async () => {
    const id = await ask(ana);
    expect(await failure(ask(ana))).toMatch(/request_pending/);
    expect(await failure(ask(ben, 'x'))).toMatch(/topic_invalid/);
    expect(await failure(ask(ben, 'Position size', -1))).toMatch(/request_time_invalid/);
    expect((await as(db, member(ben), (tx) => tx.query('select * from public.mentorship_requests'))).rows).toEqual([]);
    expect(await failure(one(member(ben), 'select public.withdraw_mentorship_request($1) as v', [id]))).toMatch(/request_not_found/);
    await one(member(ana), 'select public.withdraw_mentorship_request($1) as v', [id]);
    await ask(ana);
  });

  it('accepting opens a group session and holds the first seat at the price staff set', async () => {
    const s = await save({ request: await ask(ana), price: 65000, seats: 5 });
    const { rows } = await db.query<{ status: string; total_minor: number }>(
      'select b.status, o.total_minor from public.mentorship_bookings b join public.orders o on o.id = b.order_id where b.session_id = $1 and b.user_id = $2', [s, ana]);
    expect(rows).toEqual([{ status: 'held', total_minor: 65000 }]);
    await book(ben, s);
    expect((await list(ben)).find((r) => r.id === s)!.seats_left).toBe(3);
  });

  it('uses a credit instead of asking for a second payment', async () => {
    const a = await save();
    const order = await pay(ana, a);
    await cancel(a);
    const s = await save({ start: 100, request: await ask(ana) });
    expect(await booking(order)).toMatchObject({ session_id: s, status: 'confirmed' });
  });

  it('a declined request keeps the reason and cannot be accepted later', async () => {
    const id = await ask(ana);
    await one(staff(), `select public.admin_decline_mentorship_request($1, 'Away that week') as v`, [id]);
    expect((await as(db, member(ana), (tx) => tx.query<{ decline_reason: string }>('select decline_reason from public.mentorship_requests'))).rows[0]!.decline_reason).toBe('Away that week');
    expect(await failure(save({ request: id }))).toMatch(/request_not_found/);
    expect((await db.query('select 1 from public.mentorship_sessions')).rows).toEqual([]);
  });
});
