import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, type Db } from './harness';

// SYNTHETIC TEST DATA: fake emails and names.
let db: Db;
let owner: string;
let admin: string;
let member: string;

const mfa = (uid: string) => ({ role: 'authenticated' as const, uid, aal: 'aal2' as const });

async function invite(uid: string, role: string, email: string | null = null) {
  const { rows } = await as(db, mfa(uid), (tx) =>
    tx.query<{ r: { code: string; role: string } }>('select public.admin_create_invitation($1, $2, 14, $3) as r', [email, 'test', role]));
  return rows[0]!.r;
}

function signUp(email: string, code: string) {
  return db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('display_name', 'New Person', 'invite_code', $2::text)) returning id`,
    [email, code],
  );
}

const rolesOf = async (uid: string) =>
  (await db.query<{ role: string }>('select role::text as role from public.user_roles where user_id = $1', [uid])).rows.map((r) => r.role);

beforeEach(async () => {
  db = await createDb();
  owner = await createUser(db, 'owner@example.test', 'Owner');
  await makeAdmin(db, owner, 'owner');
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin, 'admin');
  member = await createUser(db, 'member@example.test', 'Member');
});

describe('invitations with a role', () => {
  it('an admin invitation from the owner makes the new account an admin, with an audit entry', async () => {
    const inv = await invite(owner, 'admin', 'new.admin@example.test');
    expect(inv.role).toBe('admin');
    const { rows } = await signUp('new.admin@example.test', inv.code);
    const id = rows[0]!.id;
    expect(await rolesOf(id)).toEqual(['admin']);
    const audit = await db.query<{ actor_id: string }>(
      `select actor_id from public.audit_logs where action = 'grant_role' and entity_id = $1`, [id]);
    expect(audit.rows[0]?.actor_id).toBe(owner);
  });

  it('a member invitation gives no role', async () => {
    const inv = await invite(owner, 'member');
    expect(inv.role).toBe('member');
    const { rows } = await signUp('new.member@example.test', inv.code);
    expect(await rolesOf(rows[0]!.id)).toEqual([]);
  });

  it('only the owner can issue admin invitations; admins can still issue member invitations', async () => {
    expect(await failure(invite(admin, 'admin'))).toMatch(/forbidden/);
    expect((await invite(admin, 'member')).role).toBe('member');
  });

  it('refuses owner invitations, unknown roles, members and the owner without the admin capability', async () => {
    expect(await failure(invite(owner, 'owner'))).toMatch(/role_invalid/);
    expect(await failure(invite(owner, 'superuser'))).toMatch(/role_invalid/);
    expect(await failure(invite(member, 'member'))).toMatch(/forbidden/);
    expect(await failure(as(db, { role: 'authenticated', uid: owner, aal: 'aal1' }, (tx) =>
      tx.query(`select public.admin_create_invitation(null, '', 14, 'admin')`)))).toMatch(/forbidden/);
  });

  it('an email-locked admin invitation cannot be used by someone else', async () => {
    const inv = await invite(owner, 'admin', 'right@example.test');
    const { rows } = await signUp('wrong@example.test', inv.code);
    expect(await rolesOf(rows[0]!.id)).toEqual([]);
    expect(await failure(as(db, { role: 'authenticated', uid: rows[0]!.id }, (tx) =>
      tx.query('select public.redeem_invitation($1)', [inv.code])))).toMatch(/invitation_email_mismatch/);
    expect(await rolesOf(rows[0]!.id)).toEqual([]);
  });

  it('redeeming an admin invitation after sign-up grants the role with an audit entry', async () => {
    const inv = await invite(owner, 'admin', 'late.admin@example.test');
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ('late.admin@example.test', '{}') returning id`);
    expect(await rolesOf(rows[0]!.id)).toEqual([]);
    await as(db, { role: 'authenticated', uid: rows[0]!.id }, (tx) => tx.query('select public.redeem_invitation($1)', [inv.code]));
    expect(await rolesOf(rows[0]!.id)).toEqual(['admin']);
    const audit = await db.query(`select 1 from public.audit_logs where action = 'grant_role' and entity_id = $1`, [rows[0]!.id]);
    expect(audit.rows).toHaveLength(1);
  });

  it('the role column cannot be tampered with to create owners', async () => {
    expect(await failure(db.query(`insert into public.invitations (code, role) values ('ABCDEF123456', 'owner')`))).toMatch(/check/i);
    expect(await failure(as(db, mfa(admin), (tx) => tx.query(`update public.invitations set role = 'admin'`)))).toMatch(/permission denied/);
  });
});
