import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Actor, type Db } from './harness';

let db: Db;
beforeAll(async () => { db = await createDb(); }, 60_000);

describe('take_rate_limit', () => {
  const take = (bucket: string, limit = 3, actor: Actor = { role: 'service_role' }) =>
    as(db, actor, async (tx) => (await tx.query<{ ok: boolean }>('select public.take_rate_limit($1, $2, 86400) ok', [bucket, limit])).rows[0]!.ok);

  it('allows up to the limit, then refuses, and counts each caller separately', async () => {
    expect([await take('a'), await take('a'), await take('a'), await take('a')]).toEqual([true, true, true, false]);
    expect(await take('b')).toBe(true);
  });
  it('starts again in the next window', async () => {
    await db.query(`update private.rate_limits set window_start = window_start - interval '1 day' where bucket = 'a'`);
    expect(await take('a')).toBe(true);
  });
  it('is closed to visitors and members, as is its table', async () => {
    const uid = await createUser(db, 'limits@example.test');
    for (const actor of [{ role: 'anon' }, { role: 'authenticated', uid }] as Actor[]) {
      expect(await failure(take('x', 3, actor))).toMatch(/permission denied/);
      expect(await failure(as(db, actor, (tx) => tx.query('select * from private.rate_limits')))).toMatch(/permission denied/);
    }
  });
});

it('the faster policies still hide drafts and unpublished rows from members, and show them to staff', async () => {
  await seedCatalog(db);
  await db.query(`insert into public.videos (title, category, access, publish_at) values ('Live', 'tutorial', 'all_members', now() - interval '1 day'), ('Scheduled', 'tutorial', 'all_members', now() + interval '1 day')`);
  const member = await createUser(db, 'reader@example.test');
  const suspended = await createUser(db, 'suspended@example.test');
  await db.query(`update public.profiles set status = 'suspended' where id = $1`, [suspended]);
  const admin = await createUser(db, 'staff@example.test');
  await makeAdmin(db, admin);
  const count = (actor: Actor, table: string) => as(db, actor, async (tx) => (await tx.query<{ n: number }>(`select count(*)::int n from public.${table}`)).rows[0]!.n);
  expect(await count({ role: 'anon' }, 'courses')).toBe(1);
  expect(await count({ role: 'authenticated', uid: member }, 'courses')).toBe(1);
  expect(await count({ role: 'authenticated', uid: admin, aal: 'aal2' }, 'courses')).toBe(2);
  expect(await count({ role: 'authenticated', uid: admin, aal: 'aal1' }, 'courses')).toBe(1); // no MFA, no staff view
  expect(await count({ role: 'authenticated', uid: member }, 'videos')).toBe(1);
  expect(await count({ role: 'authenticated', uid: suspended }, 'videos')).toBe(0);
  expect(await count({ role: 'authenticated', uid: admin, aal: 'aal2' }, 'videos')).toBe(2);
});
