import { expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog } from './harness';

it('counts real queue states and makes manual refunds and journal outcomes atomic and repeatable', async () => {
  const db = await createDb();
  try {
    const catalog = await seedCatalog(db);
    const uid = await createUser(db, 'operator@example.test', 'Operator');
    const buyer = await createUser(db, 'buyer@example.test', 'Buyer');
    const other = await createUser(db, 'other@example.test', 'Other buyer');
    await makeAdmin(db, uid);
    const staff = { role: 'authenticated' as const, uid, aal: 'aal2' as const };
    const person = { role: 'authenticated' as const, uid: buyer };
    const checkout = async (userId: string) => (await as(db, { ...person, uid: userId }, (tx) => tx.query<{ result: { order_id: string; total_minor: number } }>(
      "select public.start_bank_transfer('course', $1, null) as result", [catalog.courseId],
    ))).rows[0]!.result;
    const order = await checkout(buyer);
    const otherOrder = await checkout(other);
    const { rows: [account] } = await db.query<{ id: string }>(
      "insert into public.payment_accounts (label, account_name, account_number, enabled) values ('Fixture bank', 'Test account', '123456', true) returning id",
    );
    const path = `${buyer}/${order.order_id}/receipt.jpg`;
    await as(db, person, (tx) => tx.query("insert into storage.objects (bucket_id, name, owner) values ('payment-receipts', $1, $2)", [path, buyer]));
    const { rows: [proof] } = await as(db, person, (tx) => tx.query<{ id: string }>(
      "select public.submit_payment_proof($1, $2, 'FIX-99821', $3, current_date, $4, $5) as id",
      [order.order_id, account!.id, order.total_minor, path, 'a'.repeat(64)],
    ));
    const queue = 'select public.admin_work_queue() as result';
    expect(await failure(as(db, person, (tx) => tx.query(queue)))).toMatch(/forbidden/);
    const { rows: [queued] } = await as(db, staff, (tx) => tx.query<{ result: unknown }>(queue));
    expect(queued!.result).toMatchObject({ reviews: 1, pending_orders: 2, revenue: 0 });
    await as(db, staff, (tx) => tx.query("select public.admin_review_payment($1, true, 'Verified against fixture statement')", [proof!.id]));

    const refund = 'select public.admin_record_manual_refund($1, $2, $3) as result';
    const attempt = (asUser = staff, id = order.order_id, reference = 'REFUND-021') =>
      as(db, asUser, (tx) => tx.query(refund, [id, reference, 'Full transfer sent back']));
    expect(await failure(attempt({ ...staff, uid: buyer }))).toMatch(/forbidden/);
    expect(await failure(attempt(staff, otherOrder.order_id))).toMatch(/refund_order_not_paid/);
    expect((await attempt()).rows).toEqual([{ result: 'recorded' }]);
    expect((await attempt()).rows).toEqual([{ result: 'already_recorded' }]);
    expect(await failure(attempt(staff, order.order_id, 'DIFFERENT'))).toMatch(/refund_order_not_paid/);
    expect((await db.query('select status from public.orders where id = $1', [otherOrder.order_id])).rows).toEqual([{ status: 'pending' }]);
    expect((await db.query('select count(*)::int as n from public.audit_logs where entity_id = $1 and action = \'refund\'', [order.order_id])).rows).toEqual([{ n: 1 }]);
    expect((await as(db, person, (tx) => tx.query("select * from public.authorize_media('lesson', $1)", [catalog.paidLessonId]))).rows).toEqual([]);

    for (const user of [buyer, other]) {
      await db.query(`insert into public.memberships (user_id,plan_id,starts_at,ends_at,granted_by,reason)
        values ($1,$2,now() - interval '1 day',now() + interval '2 days',$3,'Fixture grant')`, [user, catalog.planId, uid]);
    }
    const courses = (actor: typeof person, ids: string[], expected: string[]) => as(db, actor, (tx) =>
      tx.query('select public.admin_set_plan_courses($1,$2::uuid[],$3::uuid[])', [catalog.planId, ids, expected]));
    expect(await failure(courses(person, [catalog.courseId], []))).toMatch(/forbidden/);
    await courses(staff, [catalog.courseId, catalog.courseId], []);
    expect(await failure(courses(staff, [], []))).toMatch(/plan_courses_changed/);
    const canView = (uid: string) => as(db, { ...person, uid }, (tx) => tx.query("select * from public.authorize_media('lesson', $1)", [catalog.paidLessonId]));
    expect((await canView(buyer)).rows).toHaveLength(1);
    expect((await canView(other)).rows).toHaveLength(1);
    const writeCheck = (who: typeof person) => as(db, who, (tx) => tx.query(
      `insert into public.lesson_practice (lesson_id, question, option_a, option_b, option_c, correct_option, explanation)
       values ($1, 'Fixture question?', 'First', 'Second', 'Third', 'option_a', 'Fixture explanation.')`,
      [catalog.paidLessonId],
    ));
    expect(await failure(writeCheck(person))).toMatch(/row-level security/);
    await writeCheck(staff);
    const practice = 'select question from public.lesson_practice where lesson_id = $1';
    expect((await as(db, { role: 'anon' }, (tx) => tx.query(practice, [catalog.paidLessonId]))).rows).toEqual([]);
    expect((await as(db, person, (tx) => tx.query(practice, [catalog.paidLessonId]))).rows).toEqual([{ question: 'Fixture question?' }]);
    expect(await failure(courses(staff, ['00000000-0000-4000-8000-000000000000'], [catalog.courseId]))).toMatch(/foreign key/);
    expect((await canView(other)).rows).toHaveLength(1);
    await courses(staff, [], [catalog.courseId]);
    expect((await canView(other)).rows).toEqual([]);
    expect((await as(db, person, (tx) => tx.query(practice, [catalog.paidLessonId]))).rows).toEqual([]);

    const { rows: [trade] } = await as(db, staff, (tx) => tx.query<{ id: string }>(
      "insert into public.trade_posts (instrument, direction, rationale, status, created_by) values ('BTCUSDT', 'long', 'Fixture course example', 'open', $1) returning id", [uid],
    ));
    const record = "select public.admin_record_trade_outcome($1, 'target_hit', $2) as result";
    expect(await failure(as(db, staff, (tx) => tx.query(record, [trade!.id, ' '])))).toMatch(/invalid_trade_outcome/);
    expect((await db.query('select status from public.trade_posts where id = $1', [trade!.id])).rows).toEqual([{ status: 'open' }]);
    const first = await as(db, staff, (tx) => tx.query(record, [trade!.id, 'Target reached']));
    expect((await as(db, staff, (tx) => tx.query(record, [trade!.id, 'Target reached']))).rows).toEqual(first.rows);
    expect(await failure(as(db, staff, (tx) => tx.query(record, [trade!.id, 'Other outcome'])))).toMatch(/trade_outcome_requires_open_trade/);
    expect((await db.query('select status from public.trade_posts where id = $1', [trade!.id])).rows).toEqual([{ status: 'closed' }]);
    expect((await db.query('select notes from public.trade_updates where trade_id = $1', [trade!.id])).rows).toEqual([{ notes: 'Target reached' }]);

    // Outcome chart attachment & authorize_media('trade_update_chart', ...) RLS enforcement.
    const { rows: [trade2] } = await as(db, staff, (tx) => tx.query<{ id: string }>(
      "insert into public.trade_posts (instrument, direction, rationale, status, created_by) values ('ETHUSDT', 'short', 'Comparison fixture', 'open', $1) returning id",
      [uid],
    ));
    const { rows: [withChart] } = await as(db, staff, (tx) => tx.query<{ id: string }>(
      "select public.admin_record_trade_outcome($1, 'stopped_out', 'Stopped at high', 'trades/updates/eth-after.png') as id",
      [trade2!.id],
    ));
    const updateChart = () => as(db, person, (tx) => tx.query("select bucket, object_path from public.authorize_media('trade_update_chart', $1)", [withChart!.id]));
    expect((await updateChart()).rows).toEqual([]); // journal switched off for members (2026-12-19)
    await db.query(`update public.settings set value = 'true' where key = 'journal_for_members'`);
    expect((await updateChart()).rows).toEqual([
      { bucket: 'trade-charts', object_path: 'trades/updates/eth-after.png' },
    ]);
    expect((await as(db, { role: 'anon' }, (tx) => tx.query("select * from public.authorize_media('trade_update_chart', $1)", [withChart!.id]))).rows).toEqual([]);
  } finally {
    await db.close();
  }
});
