import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, type Db } from './harness';

let db: Db;
let alice: string;
let admin: string;

beforeAll(async () => {
  db = await createDb();
  alice = await createUser(db, 'alice@example.test', 'Alice');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
});

describe('checkout attempt limiting', () => {
  it('allows up to the limit within the window, then refuses', async () => {
    const attempt = async () => (await as(db, { role: 'service_role' }, (tx) =>
      tx.query<{ ok: boolean }>(`select public.register_checkout_attempt($1, 3, 10) as ok`, [alice]))).rows[0]!.ok;
    expect([await attempt(), await attempt(), await attempt()]).toEqual([true, true, true]);
    expect(await attempt()).toBe(false);
  });

  it('is not callable by members', async () => {
    const msg = await failure(as(db, { role: 'authenticated', uid: alice, aal: 'aal2' }, (tx) =>
      tx.query(`select public.register_checkout_attempt($1)`, [alice])));
    expect(msg).toMatch(/permission denied/);
  });
});

describe('settings validation', () => {
  const set = (key: string, value: string) => as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
    tx.query(`update public.settings set value = $2::jsonb where key = $1`, [key, value]));

  it('rejects out-of-range and non-numeric values', async () => {
    expect(await failure(set('trade_visibility_days', '0'))).toMatch(/whole number from 1 to 365/);
    expect(await failure(set('trade_visibility_days', '"30"'))).toMatch(/must be a number/);
    expect(await failure(set('signed_url_ttl_seconds', '1.5'))).toMatch(/whole number/);
    expect(await failure(set('community_requires_membership', '1'))).toMatch(/true or false/);
  });

  it('accepts valid values and records who changed them', async () => {
    await set('trade_visibility_days', '14');
    const { rows } = await db.query<{ value: number; updated_by: string }>(`select value, updated_by from public.settings where key = 'trade_visibility_days'`);
    expect(rows[0]).toEqual({ value: 14, updated_by: admin });
  });
});
