import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, setAdminMfaRequired, type Db } from './harness';

let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let member: string;
let admin: string;

const draftSlugs = (uid: string) =>
  as(db, { role: 'authenticated', uid, aal: 'aal1' }, (tx) => tx.query<{ slug: string }>('select slug from public.courses order by slug'));

beforeAll(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  member = await createUser(db, 'member@example.test', 'Member');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin);
});

describe('admin MFA switch (pre-release)', () => {
  it('off: an aal1 admin sees drafts and can edit; a member still cannot', async () => {
    await setAdminMfaRequired(db, false);
    const all = (await draftSlugs(admin)).rows.map((r) => r.slug);
    expect(all.length).toBeGreaterThan(1);
    const write = await as(db, { role: 'authenticated', uid: admin, aal: 'aal1' }, (tx) =>
      tx.query(`update public.courses set title = 'Changed' where id = $1`, [ids.courseId]));
    expect(write.affectedRows).toBe(1);

    expect((await draftSlugs(member)).rows.map((r) => r.slug)).toEqual(['price-action-101']);
    const memberWrite = await as(db, { role: 'authenticated', uid: member, aal: 'aal1' }, (tx) =>
      tx.query(`update public.courses set title = 'Hacked' where id = $1`, [ids.courseId]));
    expect(memberWrite.affectedRows).toBe(0);
  });

  it('on: the same aal1 admin is treated as a member again', async () => {
    await setAdminMfaRequired(db, true);
    expect((await draftSlugs(admin)).rows.map((r) => r.slug)).toEqual(['price-action-101']);
  });

  it('a missing setting counts as required (fails closed)', async () => {
    await db.query(`delete from private.security_config where key = 'admin_mfa_required'`);
    expect((await draftSlugs(admin)).rows.map((r) => r.slug)).toEqual(['price-action-101']);
    await db.query(`insert into private.security_config (key, enabled) values ('admin_mfa_required', true)`);
  });

  it('the app can read the switch, but nobody can change it through the API', async () => {
    await setAdminMfaRequired(db, false);
    const read = await as(db, { role: 'authenticated', uid: member }, (tx) =>
      tx.query<{ v: boolean }>('select public.admin_mfa_required() as v'));
    expect(read.rows[0]?.v).toBe(false);
    expect(await failure(as(db, { role: 'anon' }, (tx) => tx.query('select public.admin_mfa_required()')))).toMatch(/permission denied/);
    expect(await failure(as(db, { role: 'authenticated', uid: admin, aal: 'aal2' }, (tx) =>
      tx.query(`update private.security_config set enabled = false`)))).toMatch(/permission denied/);
    await setAdminMfaRequired(db, true);
  });
});
