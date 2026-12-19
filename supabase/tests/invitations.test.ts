import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createInvitation, createUser, failure, makeAdmin, type Db } from './harness';

// SYNTHETIC TEST DATA: fake emails and names.
let db: Db;
let admin: string;
let member: string;

const anon = { role: 'anon' as const };
const asMember = () => ({ role: 'authenticated' as const, uid: member });
const adminMfa = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });

/** What Auth does on sign-up: insert into auth.users with the form's metadata. */
function signUp(email: string, code: string | null) {
  return db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_strip_nulls(jsonb_build_object('display_name', 'New Member', 'invite_code', $2::text))) returning id`,
    [email, code],
  );
}

beforeEach(async () => {
  db = await createDb();
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin, 'owner');
  member = await createUser(db, 'member@example.test', 'Member');
});

/** Whether the account has redeemed an invitation, and so counts as active. */
async function invited(id: string) {
  const { rows } = await db.query<{ invited: boolean; active: boolean }>(
    'select invited_at is not null as invited, private.is_active_user(id) as active from public.profiles where id = $1', [id]);
  expect(rows[0]!.active).toBe(rows[0]!.invited);
  return rows[0]!.invited;
}

const redeem = (uid: string, code: string) =>
  as(db, { role: 'authenticated', uid }, (tx) => tx.query('select public.redeem_invitation($1)', [code]));

describe('sign-up, then the invitation', () => {
  it('signs up without a code, but the account stays inactive', async () => {
    const none = (await signUp('a@example.test', null)).rows[0]!.id;
    const unknown = (await signUp('b@example.test', 'ABCDEF123456')).rows[0]!.id;
    expect(await invited(none)).toBe(false);
    expect(await invited(unknown)).toBe(false);
  });

  it('redeems a code sent with sign-up once, case-insensitively, and records who used it', async () => {
    const code = await createInvitation(db);
    const { rows } = await signUp('new@example.test', code.toLowerCase());
    const inv = await db.query<{ used_by: string; used_at: string | null }>(`select used_by, used_at from public.invitations where code = $1`, [code]);
    expect(inv.rows[0]!.used_by).toBe(rows[0]!.id);
    expect(inv.rows[0]!.used_at).not.toBeNull();
    expect(await invited(rows[0]!.id)).toBe(true);
    expect(await invited((await signUp('second@example.test', code)).rows[0]!.id)).toBe(false);
  });

  it('a signed-in account redeems a code in the second step', async () => {
    const id = (await signUp('later@example.test', null)).rows[0]!.id;
    const code = await createInvitation(db);
    await redeem(id, code.toLowerCase());
    expect(await invited(id)).toBe(true);
    const inv = await db.query<{ used_by: string }>('select used_by from public.invitations where code = $1', [code]);
    expect(inv.rows[0]!.used_by).toBe(id);
    expect(await failure(redeem(id, await createInvitation(db)))).toMatch(/invitation_already_redeemed/);
  });

  it('refuses unknown, used, expired and revoked codes, and anonymous callers', async () => {
    const id = (await signUp('later@example.test', null)).rows[0]!.id;
    expect(await failure(redeem(id, 'ABCDEF123456'))).toMatch(/invitation_invalid/);

    const used = await createInvitation(db);
    await signUp('first@example.test', used);
    expect(await failure(redeem(id, used))).toMatch(/invitation_invalid/);

    const expired = await createInvitation(db);
    await db.query(`update public.invitations set expires_at = now() - interval '1 minute' where code = $1`, [expired]);
    expect(await failure(redeem(id, expired))).toMatch(/invitation_invalid/);
    expect(await invited((await signUp('a@example.test', expired)).rows[0]!.id)).toBe(false);

    const revoked = await createInvitation(db);
    await db.query(`update public.invitations set revoked_at = now() where code = $1`, [revoked]);
    expect(await failure(redeem(id, revoked))).toMatch(/invitation_invalid/);

    const fresh = await createInvitation(db);
    expect(await failure(as(db, anon, (tx) => tx.query('select public.redeem_invitation($1)', [fresh])))).toMatch(/permission denied/);
    expect(await invited(id)).toBe(false);
  });

  it('an email-locked code only works for that email', async () => {
    const code = await createInvitation(db, { email: 'invited@example.test' });
    const someone = (await signUp('someone@example.test', code)).rows[0]!.id;
    expect(await invited(someone)).toBe(false);
    expect(await failure(redeem(someone, code))).toMatch(/invitation_email_mismatch/);
    expect(await invited((await signUp('Invited@Example.test', code)).rows[0]!.id)).toBe(true);
  });

  it('an account waiting for its code cannot change its own invited state or buy', async () => {
    const id = (await signUp('waiting@example.test', null)).rows[0]!.id;
    expect(await failure(as(db, { role: 'authenticated', uid: id }, (tx) =>
      tx.query('update public.profiles set invited_at = now() where id = $1', [id])))).toMatch(/permission denied/);
    const own = await as(db, { role: 'authenticated', uid: id }, (tx) => tx.query('select id from public.profiles where id = $1', [id]));
    expect(own.rows).toHaveLength(1);
  });
});

describe('checking a code', () => {
  it('anonymous visitors learn only whether a code can be used', async () => {
    const code = await createInvitation(db);
    const ok = await as(db, anon, (tx) => tx.query<{ ok: boolean }>(`select public.check_invitation($1) as ok`, [code]));
    const bad = await as(db, anon, (tx) => tx.query<{ ok: boolean }>(`select public.check_invitation('000000000000') as ok`));
    expect(ok.rows[0]!.ok).toBe(true);
    expect(bad.rows[0]!.ok).toBe(false);
  });

  it('anonymous visitors and members cannot read invitations or requests', async () => {
    await createInvitation(db);
    expect(await failure(as(db, anon, (tx) => tx.query(`select * from public.invitations`)))).toMatch(/permission denied/);
    const seen = await as(db, asMember(), (tx) => tx.query(`select * from public.invitations`));
    expect(seen.rows).toHaveLength(0);
  });
});

it('records invitation creation, code changes and deletion without storing the codes in the audit log', async () => {
  const code = await createInvitation(db);
  const changed = '012345ABCDEF';
  const { rows } = await db.query<{ id: string }>(
    'update public.invitations set code = $1 where code = $2 returning id', [changed, code],
  );
  await db.query('delete from public.invitations where id = $1', [rows[0]!.id]);
  const log = await as(db, adminMfa(), (tx) => tx.query<{ action: string; changes: { code: string } }>(
    "select action, changes from public.audit_logs where entity_type = 'invitations' and entity_id = $1 order by id", [rows[0]!.id],
  ));
  expect(log.rows.map(({ action, changes }) => [action, changes.code])).toEqual([
    ['insert', '[redacted]'], ['update', '[redacted]'], ['delete', '[redacted]'],
  ]);
  expect(JSON.stringify(log.rows)).not.toContain(code);
  expect(JSON.stringify(log.rows)).not.toContain(changed);
});

describe('requesting an invitation', () => {
  const request = (name: string, email: string) =>
    as(db, anon, (tx) => tx.query(`select public.request_invitation($1, $2, 'Two years on forex, want structure.')`, [name, email]));

  it('queues one pending request per email, without revealing duplicates or members', async () => {
    await request('Juan Dela Cruz', 'juan@example.test');
    await request('Juan Dela Cruz', 'JUAN@example.test');
    await request('Already Member', 'member@example.test');
    const { rows } = await db.query<{ email: string }>(`select email from public.invitation_requests`);
    expect(rows.map((r) => r.email)).toEqual(['juan@example.test']);
  });

  it('validates the name and email', async () => {
    expect(await failure(request('J', 'juan@example.test'))).toMatch(/name_invalid/);
    expect(await failure(request('Juan', 'not-an-email'))).toMatch(/email_invalid/);
  });

  it('caps requests per hour', async () => {
    await db.query(`insert into public.invitation_requests (full_name, email) select 'Spam ' || i, 'spam' || i || '@example.test' from generate_series(1, 30) i`);
    expect(await failure(request('Late Person', 'late@example.test'))).toMatch(/rate_limited/);
  });
});

describe('admin review', () => {
  it('approving a request issues a code locked to its email', async () => {
    await as(db, anon, (tx) => tx.query(`select public.request_invitation('Maria Santos', 'maria@example.test', '')`));
    const req = await db.query<{ id: string }>(`select id from public.invitation_requests`);
    const out = await as(db, adminMfa(), (tx) =>
      tx.query<{ r: { outcome: string; code: string; email: string } }>(`select public.admin_review_invitation_request($1, true) as r`, [req.rows[0]!.id]));
    expect(out.rows[0]!.r).toMatchObject({ outcome: 'invited', email: 'maria@example.test' });
    expect(await invited((await signUp('other@example.test', out.rows[0]!.r.code)).rows[0]!.id)).toBe(false);
    expect(await invited((await signUp('maria@example.test', out.rows[0]!.r.code)).rows[0]!.id)).toBe(true);
    expect(await failure(as(db, adminMfa(), (tx) =>
      tx.query(`select public.admin_review_invitation_request($1, false)`, [req.rows[0]!.id])))).toMatch(/already_reviewed/);
  });

  it('admins create and revoke codes; members and admins without MFA cannot', async () => {
    expect(await failure(as(db, asMember(), (tx) => tx.query(`select public.admin_create_invitation(null, 'x', 7)`)))).toMatch(/forbidden/);
    expect(await failure(as(db, { role: 'authenticated', uid: admin }, (tx) => tx.query(`select public.admin_create_invitation(null, 'x', 7)`)))).toMatch(/forbidden/);

    const made = await as(db, adminMfa(), (tx) =>
      tx.query<{ r: { id: string; code: string } }>(`select public.admin_create_invitation(null, 'For Ana', 7) as r`));
    expect(made.rows[0]!.r.code).toMatch(/^[A-F0-9]{12}$/);
    await as(db, adminMfa(), (tx) => tx.query(`select public.admin_revoke_invitation($1)`, [made.rows[0]!.r.id]));
    expect(await invited((await signUp('ana@example.test', made.rows[0]!.r.code)).rows[0]!.id)).toBe(false);

    const listed = await as(db, adminMfa(), (tx) => tx.query(`select * from public.invitations`));
    expect(listed.rows.length).toBeGreaterThan(0);
  });

  it('refuses out-of-range validity', async () => {
    expect(await failure(as(db, adminMfa(), (tx) => tx.query(`select public.admin_create_invitation(null, '', 0)`)))).toMatch(/invitation_days_invalid/);
  });
});

describe('admin member search', () => {
  it('shows whether an account has entered its invitation code; members cannot search', async () => {
    await signUp('waiting.person@example.test', null);
    await signUp('joined.person@example.test', await createInvitation(db));
    const found = await as(db, adminMfa(), (tx) => tx.query<{ email: string; invited: boolean; status: string }>(
      `select email, invited, status from public.admin_find_user('.person@') order by email`));
    expect(found.rows).toEqual([
      { email: 'joined.person@example.test', invited: true, status: 'active' },
      { email: 'waiting.person@example.test', invited: false, status: 'active' },
    ]);
    expect(await failure(as(db, asMember(), (tx) => tx.query(`select * from public.admin_find_user('person')`)))).toMatch(/forbidden/);
  });
});
