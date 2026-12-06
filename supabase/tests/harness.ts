import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');

export type Db = PGlite;
export type Actor =
  | { role: 'anon' }
  | { role: 'authenticated'; uid: string; aal?: 'aal1' | 'aal2' }
  | { role: 'service_role' };

/** Fresh database with the shim and every migration applied in filename order. */
export async function createDb(): Promise<Db> {
  const db = new PGlite();
  await db.exec(readFileSync(join(here, 'supabase-shim.sql'), 'utf8'));
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
  // Tests run with the release setting: admins need MFA. The pre-release "off" state is tested on its own.
  await setAdminMfaRequired(db, true);
  return db;
}

/** Sets the admin MFA switch (private.security_config), as the owner would in the SQL Editor. */
export async function setAdminMfaRequired(db: Db, enabled: boolean): Promise<void> {
  await db.query(`update private.security_config set enabled = $1 where key = 'admin_mfa_required'`, [enabled]);
}

/** Runs fn as a PostgREST-like caller: SET LOCAL ROLE plus JWT claims, inside one transaction. */
export async function as<T>(db: Db, actor: Actor, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims =
      actor.role === 'authenticated'
        ? { sub: actor.uid, role: 'authenticated', aal: actor.aal ?? 'aal1' }
        : { role: actor.role };
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${actor.role}`);
    return fn(tx);
  });
}

/** Expects the callback to fail; returns the database error message. */
export async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected the operation to be rejected, but it succeeded');
}

/** Signs a user up the way Auth does: sign-up is invitation-only, so an invitation is issued first. */
export async function createUser(db: Db, email: string, displayName = 'Test Member'): Promise<string> {
  const code = await createInvitation(db);
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('display_name', $2::text, 'invite_code', $3::text)) returning id`,
    [email, displayName, code],
  );
  return rows[0]!.id;
}

/** Issues an invitation directly (as the database owner) and returns its code. */
export async function createInvitation(db: Db, opts: { email?: string; days?: number } = {}): Promise<string> {
  const { rows } = await db.query<{ code: string }>(
    `insert into public.invitations (code, email, expires_at) values (private.new_invitation_code(), $1, now() + make_interval(days => $2)) returning code`,
    [opts.email ?? null, opts.days ?? 14],
  );
  return rows[0]!.code;
}

export async function makeAdmin(db: Db, uid: string, role: 'admin' | 'owner' = 'admin'): Promise<void> {
  await db.query(`insert into public.user_roles (user_id, role) values ($1, $2)`, [uid, role]);
}

/** Synthetic catalog: one published course (2 lessons: preview + paid), one draft course, one plan. */
export async function seedCatalog(db: Db) {
  const course = await db.query<{ id: string }>(
    `insert into public.courses (slug, title, price_minor, status) values ('price-action-101', 'Price Action 101', 149900, 'published') returning id`,
  );
  const draft = await db.query<{ id: string }>(
    `insert into public.courses (slug, title, price_minor, status) values ('unreleased', 'Unreleased Course', 99900, 'draft') returning id`,
  );
  const courseId = course.rows[0]!.id;
  const chapter = await db.query<{ id: string }>(
    `insert into public.chapters (course_id, title, sort_order) values ($1, 'Foundations', 1) returning id`,
    [courseId],
  );
  const chapterId = chapter.rows[0]!.id;
  const preview = await db.query<{ id: string }>(
    `insert into public.lessons (chapter_id, title, sort_order, is_preview, status) values ($1, 'Reading a candle', 1, true, 'published') returning id`,
    [chapterId],
  );
  const paid = await db.query<{ id: string }>(
    `insert into public.lessons (chapter_id, title, sort_order, is_preview, status) values ($1, 'Market structure', 2, false, 'published') returning id`,
    [chapterId],
  );
  await db.query(
    `insert into public.lesson_assets (lesson_id, object_path) values ($1, 'courses/pa101/preview.mp4'), ($2, 'courses/pa101/structure.mp4')`,
    [preview.rows[0]!.id, paid.rows[0]!.id],
  );
  const plan = await db.query<{ id: string }>(
    `insert into public.plans (slug, name, price_minor, duration_days, enabled) values ('monthly', 'Monthly membership', 49900, 30, true) returning id`,
  );
  return {
    courseId,
    draftCourseId: draft.rows[0]!.id,
    previewLessonId: preview.rows[0]!.id,
    paidLessonId: paid.rows[0]!.id,
    planId: plan.rows[0]!.id,
  };
}
