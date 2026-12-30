import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { as, createDb, failure, type Db } from './harness';

// SYNTHETIC TEST DATA: fake emails and names.
let db: Db;
beforeAll(async () => { db = await createDb(); });

/** What Auth writes when an account is created, before the address is confirmed. */
const create = async (email: string, provider: 'google' | 'email', meta: object = {}) => (await db.query<{ id: string }>(
  'insert into auth.users (email, raw_app_meta_data, raw_user_meta_data) values ($1, $2, $3) returning id',
  [email, { provider, providers: [provider] }, meta])).rows[0]!.id;
const link = (id: string) => db.query(`insert into auth.identities (user_id, provider, provider_id) values ($1::uuid, 'google', $1::uuid::text)`, [id]);
const confirm = (id: string) => db.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
/** A first Google sign-in: account, identity and confirmation in that order. */
const googleSignIn = async (email: string, meta: object = {}) => {
  const id = await create(email, 'google', meta);
  await link(id);
  await confirm(id);
  return id;
};
const active = async (id: string) => (await db.query<{ a: boolean }>('select private.is_active_user($1) as a', [id])).rows[0]!.a;
const profile = async (id: string) => (await db.query<{ display_name: string; status: string }>('select display_name, status from public.profiles where id = $1', [id])).rows;

describe('Google sign-in activates the account (ADR 0015)', () => {
  it('creates one active profile named after the Google account', async () => {
    const id = await googleSignIn('new@example.test', { full_name: 'Maria Santos', name: 'Maria Santos' });
    expect(await active(id)).toBe(true);
    expect(await profile(id)).toEqual([{ display_name: 'Maria Santos', status: 'active' }]);
  });

  it('accepts any Google name: long, one letter, or none', async () => {
    const long = await googleSignIn('long@example.test', { full_name: 'x'.repeat(39) + ' yz' });
    expect((await profile(long))[0]!.display_name).toBe('x'.repeat(39));
    for (const [email, meta] of [['one@example.test', { full_name: 'A' }], ['none@example.test', {}]] as const) {
      expect((await profile(await googleSignIn(email, meta)))[0]!.display_name).toMatch(/^Member /);
    }
  });

  it('gives no staff role, membership or course', async () => {
    const id = await googleSignIn('plain@example.test');
    for (const table of ['user_roles', 'memberships', 'entitlements']) {
      expect((await db.query(`select 1 from public.${table} where user_id = $1`, [id])).rows, table).toHaveLength(0);
    }
  });

  it('leaves an email and password account inactive, even after its address is confirmed', async () => {
    const id = await create('password@example.test', 'email', { provider: 'google', providers: ['google'] });
    await confirm(id);
    expect(await active(id)).toBe(false);
  });

  it('a member cannot activate themselves or pretend to come from Google', async () => {
    const id = await create('cheat@example.test', 'email');
    const me = { role: 'authenticated' as const, uid: id };
    for (const [sql, values] of [
      ['update public.profiles set invited_at = now() where id = $1', [id]],
      [`update auth.users set raw_app_meta_data = '{"provider":"google"}' where id = $1`, [id]],
      [`insert into auth.identities (user_id, provider, provider_id) values ($1, 'google', 'fake')`, [id]],
    ] as const) expect(await failure(as(db, me, (tx) => tx.query(sql, [...values]))), sql).toMatch(/permission denied/);
    expect(await active(id)).toBe(false);
  });

  it('keeps an existing account as it was when Google is linked to it', async () => {
    const id = await create('member@example.test', 'email', { display_name: 'Ana' });
    await confirm(id);
    await db.query(`update public.profiles set invited_at = '2026-12-01' where id = $1`, [id]);
    await db.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [id]);
    await link(id);
    await db.query(`update auth.users set raw_user_meta_data = '{"full_name":"Someone Else"}' where id = $1`, [id]);
    expect(await active(id)).toBe(true);
    expect(await profile(id)).toEqual([{ display_name: 'Ana', status: 'active' }]);
    expect((await db.query('select role from public.user_roles where user_id = $1', [id])).rows).toEqual([{ role: 'admin' }]);
    const at = await db.query<{ d: string }>(`select invited_at::date::text as d from public.profiles where id = $1`, [id]);
    expect(at.rows[0]!.d).toBe('2026-12-01');
  });

  it('activates an unconfirmed password account that finishes with Google instead', async () => {
    const id = await create('switch@example.test', 'email');
    await link(id);
    await confirm(id);
    expect(await active(id)).toBe(true);
  });

  it('never reopens a suspended account', async () => {
    const id = await googleSignIn('suspended@example.test');
    await db.query(`update public.profiles set status = 'suspended' where id = $1`, [id]);
    await link(id).catch(() => undefined);
    await db.query('update auth.users set email_confirmed_at = null where id = $1', [id]);
    await confirm(id);
    expect(await active(id)).toBe(false);
  });

  it('the earlier migration let in people who had confirmed and were waiting for a code, and nobody else', async () => {
    const waiting = await db.query<{ id: string }>(`insert into auth.users (email, email_confirmed_at) values ('waiting@example.test', now()) returning id`);
    const unconfirmed = await create('unconfirmed@example.test', 'email');
    const file = readdirSync('supabase/migrations').find((f) => f.endsWith('_email_confirmation_activates_account.sql'))!;
    await db.query(/update public\.profiles p set[\s\S]*?;/.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'))![0]);
    expect(await active(waiting.rows[0]!.id)).toBe(true);
    expect(await active(unconfirmed)).toBe(false);
  });
});
