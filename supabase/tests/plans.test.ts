import { expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin } from './harness';

it('lets verified staff create an audited hidden plan and publish it for buyers', async () => {
  const db = await createDb();
  try {
    const admin = await createUser(db, 'staff@example.test', 'Staff');
    const member = await createUser(db, 'buyer@example.test', 'Buyer');
    await makeAdmin(db, admin);
    const staff = { role: 'authenticated' as const, uid: admin, aal: 'aal2' as const };
    const buyer = { role: 'authenticated' as const, uid: member, aal: 'aal2' as const };
    const insert = "insert into public.plans (slug, name, price_minor, duration_days) values ('founders', 'Founders', 45990, 45) returning id";
    const getPlan = "select slug from public.plans where slug = 'founders'";

    expect(await failure(as(db, buyer, (tx) => tx.query(insert)))).toMatch(/row-level security/);
    expect(await failure(as(db, { ...staff, aal: 'aal1' }, (tx) => tx.query(insert)))).toMatch(/row-level security/);
    const saved = await as(db, staff, (tx) => tx.query<{ id: string }>(insert));
    const id = saved.rows[0]!.id;
    expect(await failure(as(db, staff, (tx) => tx.query(insert)))).toMatch(/duplicate key/);
    expect((await as(db, buyer, (tx) => tx.query(getPlan))).rows).toEqual([]);

    const published = await as(db, staff, (tx) => tx.query('update public.plans set enabled = true where id = $1', [id]));
    expect(published.affectedRows).toBe(1);
    expect((await as(db, { role: 'anon' }, (tx) => tx.query(getPlan))).rows).toEqual([{ slug: 'founders' }]);

    const log = await as(db, staff, (tx) => tx.query(
      "select action, actor_id from public.audit_logs where entity_type = 'plans' and entity_id = $1 order by id", [id],
    ));
    expect(log.rows).toEqual([{ action: 'insert', actor_id: admin }, { action: 'update', actor_id: admin }]);
  } finally {
    await db.close();
  }
});
