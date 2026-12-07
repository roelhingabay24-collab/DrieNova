import { expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin } from './harness';

it('limits account setup to staff, keeps temporary passwords private, and consumes activation proof once', async () => {
  const db = await createDb();
  try {
    const owner = await createUser(db, 'owner@example.test', 'Owner');
    const admin = await createUser(db, 'admin@example.test', 'Admin');
    const member = await createUser(db, 'member@example.test', 'Member');
    await makeAdmin(db, owner, 'owner');
    await makeAdmin(db, admin);
    const actor = (uid: string, aal: 'aal1' | 'aal2' = 'aal2') => ({ role: 'authenticated' as const, uid, aal });
    const prepare = (actorId: ReturnType<typeof actor>, role: string, email = 'invitee@example.test', verified = true) =>
      as(db, actorId, (tx) => tx.query<{ setup: { setup_id: string; temporary_password: string } }>(
        "select public.admin_prepare_account($1, 'New Operator', $2, $3) as setup", [email, verified, role],
      ));

    expect(await failure(prepare(actor(member), 'member'))).toMatch(/forbidden/);
    expect(await failure(prepare(actor(admin, 'aal1'), 'member'))).toMatch(/forbidden/);
    expect(await failure(prepare(actor(admin), 'admin'))).toMatch(/forbidden/);
    expect(await failure(prepare(actor(owner), 'owner'))).toMatch(/role_invalid/);
    expect(await failure(prepare(actor(owner), 'admin', 'invitee@example.test', false))).toMatch(/email_verification_required/);
    const { rows } = await prepare(actor(owner), 'admin');
    const { setup_id: setup, temporary_password: password } = rows[0]!.setup;
    expect(password).toMatch(/^Aa1![a-f0-9]{32}$/);
    expect(await failure(prepare(actor(admin), 'member'))).toMatch(/account_setup_exists/);
    expect(await failure(prepare(actor(owner), 'member', 'member@example.test'))).toMatch(/account_exists/);
    expect((await db.query("select id from auth.users where email = 'invitee@example.test'")).rows).toEqual([]);

    const verify = (setupId: string, credential: string) => as(db, { role: 'service_role' }, (tx) => tx.query<{
      verified: { proof: string; invite_code: string; email: string } | null;
    }>('select public.verify_account_setup($1, $2) as verified', [setupId, credential]));
    const code = (await db.query<{ code: string }>("select code from public.invitations where email = 'invitee@example.test'")).rows[0]!.code;
    expect((await as(db, { role: 'anon' }, (tx) => tx.query('select public.check_invitation($1) as valid', [code]))).rows).toEqual([{ valid: false }]);
    expect(await failure(as(db, actor(admin), (tx) => tx.query('select public.verify_account_setup($1, $2)', [setup, password])))).toMatch(/permission denied/);
    const pending = (await prepare(actor(admin), 'member', 'revoked@example.test')).rows[0]!.setup;
    expect((await verify(pending.setup_id, password)).rows[0]!.verified).toBeNull();
    expect((await verify(setup, 'wrong')).rows[0]!.verified).toBeNull();
    const signup = (email: string, proof?: string) => db.query<{ id: string; raw_user_meta_data: Record<string, string> }>(
      'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id, raw_user_meta_data',
      [email, JSON.stringify({ invite_code: code, account_setup_proof: proof, display_name: 'Wrong name' })],
    );
    expect(await failure(signup('invitee@example.test'))).toMatch(/invitation_required/);
    expect(await failure(signup('invitee@example.test', password))).toMatch(/invitation_required/);
    const verified = (await verify(setup, password)).rows[0]!.verified!;
    expect(verified).toMatchObject({ invite_code: code, email: 'invitee@example.test' });
    expect(await failure(signup('other@example.test', verified.proof))).toMatch(/invitation_required/);
    const user = (await signup('invitee@example.test', verified.proof)).rows[0]!;
    expect(user.raw_user_meta_data).toEqual({ invite_code: code, display_name: 'New Operator' });
    expect((await db.query('select role from public.user_roles where user_id = $1', [user.id])).rows).toEqual([{ role: 'admin' }]);
    expect((await verify(setup, password)).rows[0]!.verified).toBeNull();
    expect(JSON.stringify((await db.query('select changes from public.audit_logs')).rows)).not.toContain(password);

    await db.query("update public.invitations set revoked_at = now() where email = 'revoked@example.test'");
    expect((await verify(pending.setup_id, pending.temporary_password)).rows[0]!.verified).toBeNull();
    const replace = (uid: string, id: string) => as(db, actor(uid), (tx) => tx.query<{
      setup: { setup_id: string; temporary_password: string; email: string; role: string };
    }>('select public.admin_replace_account_setup($1) as setup', [id]));
    expect(await failure(replace(member, pending.setup_id))).toMatch(/forbidden/);
    const swapped = (await replace(admin, pending.setup_id)).rows[0]!.setup;
    expect(swapped).toMatchObject({ email: 'revoked@example.test', role: 'member' });
    expect(swapped.temporary_password).not.toBe(pending.temporary_password);
    expect((await verify(swapped.setup_id, swapped.temporary_password)).rows[0]!.verified?.email).toBe(swapped.email);
    expect(await failure(replace(admin, pending.setup_id))).toMatch(/setup_not_replaceable/);
    expect(await failure(replace(admin, swapped.setup_id))).toMatch(/setup_not_replaceable/);
    const expiredAdmin = (await prepare(actor(owner), 'admin', 'future-admin@example.test')).rows[0]!.setup;
    await db.query("update public.invitations set expires_at = now() - interval '1 day' where id = $1", [expiredAdmin.setup_id]);
    expect(await failure(replace(admin, expiredAdmin.setup_id))).toMatch(/forbidden/);
    expect((await replace(owner, expiredAdmin.setup_id)).rows[0]!.setup).toMatchObject({ role: 'admin', email: 'future-admin@example.test' });
  } finally {
    await db.close();
  }
});
