import { expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin } from './harness';

it('reserves usernames for prepared members and creates the account only on activation', async () => {
  const db = await createDb();
  try {
    const admin = await createUser(db, 'staff@example.test');
    const member = await createUser(db, 'member@example.test');
    await makeAdmin(db, admin);
    const prepare = (uid: string, username: string) => as(db, { role: 'authenticated', uid, aal: 'aal2' }, (tx) =>
      tx.query<{ setup: { email: string; temporary_password: string; role: string } }>(
        'select public.admin_prepare_username_account($1) as setup', [username],
      ));
    const email = 'tester-one@accounts.drienova.invalid';
    expect(await failure(prepare(member, 'Tester-One'))).toMatch(/forbidden/);
    expect(await failure(prepare(admin, 'person@example.test'))).toMatch(/username_invalid/);
    const { setup } = (await prepare(admin, 'Tester-One')).rows[0]!;
    expect(setup).toMatchObject({ email, role: 'member' });
    expect(await failure(prepare(admin, 'tester-one'))).toMatch(/account_setup_exists/);
    const second = (await prepare(admin, 'Tester-Two')).rows[0]!.setup;
    const verify = (address: string, password: string) => as(db, { role: 'service_role' }, (tx) =>
      tx.query<{ proof: { invite_code: string; proof: string } | null }>('select public.verify_signin_setup($1, $2) as proof', [address, password]));
    expect((await verify(email, second.temporary_password)).rows[0]!.proof).toBeNull();
    expect((await db.query('select id from auth.users where email = $1', [email])).rows).toEqual([]);
    expect(await failure(as(db, { role: 'anon' }, (tx) => tx.query('select public.verify_signin_setup($1, $2)', [email, setup.temporary_password])))).toMatch(/permission denied/);
    const proof = (await verify(email, setup.temporary_password)).rows[0]!.proof!;
    const activate = (code: string, activationProof?: string) => db.query<{ id: string }>(
      'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
      [email, JSON.stringify({ invite_code: code, account_setup_proof: activationProof })],
    );
    expect(await failure(activate(proof.invite_code))).toMatch(/username_address_reserved/);
    const alternate = (await db.query<{ code: string }>('insert into public.invitations (code) values (private.new_invitation_code()) returning code')).rows[0]!.code;
    expect(await failure(activate(alternate, proof.proof))).toMatch(/username_address_reserved/);
    const id = (await activate(proof.invite_code, proof.proof)).rows[0]!.id;
    expect((await db.query('select role from public.user_roles where user_id = $1', [id])).rows).toEqual([]);
    expect((await verify(email, setup.temporary_password)).rows[0]!.proof).toBeNull();
    expect((await verify(second.email, second.temporary_password)).rows[0]!.proof).not.toBeNull();
    expect(await failure(db.query('update auth.users set email = $1 where id = $2', [second.email, member]))).toMatch(/username_address_reserved/);
  } finally {
    await db.close();
  }
});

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
    const legacySignIn = await as(db, { role: 'service_role' }, (tx) => tx.query<{ verified: { email: string } }>(
      'select public.verify_signin_setup($1, $2) as verified', ['revoked@example.test', pending.temporary_password],
    ));
    expect(legacySignIn.rows[0]!.verified.email).toBe('revoked@example.test');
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
    expect(await failure(replace(admin, setup))).toMatch(/setup_not_replaceable/);
    const reset = (await replace(admin, swapped.setup_id)).rows[0]!.setup;
    expect(reset).toMatchObject({ email: swapped.email, role: swapped.role });
    expect(reset.temporary_password).not.toBe(swapped.temporary_password);
    expect((await verify(swapped.setup_id, swapped.temporary_password)).rows[0]!.verified).toBeNull();
    expect((await verify(reset.setup_id, reset.temporary_password)).rows[0]!.verified?.email).toBe(reset.email);
    expect(await failure(replace(admin, swapped.setup_id))).toMatch(/setup_not_replaceable/);
    const expiredAdmin = (await prepare(actor(owner), 'admin', 'future-admin@example.test')).rows[0]!.setup;
    expect(await failure(replace(admin, expiredAdmin.setup_id))).toMatch(/forbidden/);
    expect((await verify(expiredAdmin.setup_id, expiredAdmin.temporary_password)).rows[0]!.verified?.email).toBe('future-admin@example.test');
    await db.query("update public.invitations set expires_at = now() - interval '1 day' where id = $1", [expiredAdmin.setup_id]);
    expect(await failure(replace(admin, expiredAdmin.setup_id))).toMatch(/forbidden/);
    expect((await replace(owner, expiredAdmin.setup_id)).rows[0]!.setup).toMatchObject({ role: 'admin', email: 'future-admin@example.test' });
  } finally {
    await db.close();
  }
});
