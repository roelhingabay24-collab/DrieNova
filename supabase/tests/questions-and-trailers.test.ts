import { beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, createUser, failure, makeAdmin, seedCatalog, type Actor, type Db } from './harness';

// SYNTHETIC TEST DATA.
let db: Db;
let ids: Awaited<ReturnType<typeof seedCatalog>>;
let admin: string;
let member: string;  // active membership
let buyer: string;   // owns a course, no membership
const user = (uid: string) => ({ role: 'authenticated' as const, uid });
const adminCtx = () => ({ role: 'authenticated' as const, uid: admin, aal: 'aal2' as const });
type Item = { id: string; question: string; options: string[]; choice: number | null; correct: number | null; why: string | null };

const call = async <T,>(actor: Actor, sql: string, args: unknown[] = []) => (await as(db, actor, (tx) => tx.query<{ r: T }>(`select ${sql} as r`, args))).rows[0]!.r;
const post = (question: string, options = ['Above the high', 'Below the low', 'Anywhere'], correct = 2, id: string | null = null, actor: Actor = adminCtx()) =>
  call<string>(actor, `public.admin_save_question($1, $2, $3, $4, 'The idea is wrong there.')`, [id, question, options, correct]);
const today = (uid: string) => call<{ locked: boolean; questions: Item[] }>(user(uid), 'public.qa_today()');
const answer = (uid: string, id: string, choice: number) => call<{ choice: number; correct: number; why: string }>(user(uid), 'public.answer_question($1, $2)', [id, choice]);
const list = async (open: boolean) => (await as(db, adminCtx(), (tx) => tx.query<{ id: string; answers: number; right_answers: number; total: number }>(`select * from public.admin_questions($1)`, [open]))).rows;
const age = (id: string, hours: number) => db.query(`update public.qa_questions set posted_at = now() - make_interval(hours => $2) where id = $1`, [id, hours]);

beforeEach(async () => {
  db = await createDb();
  ids = await seedCatalog(db);
  admin = await createUser(db, 'admin@example.test', 'Admin');
  await makeAdmin(db, admin, 'owner');
  member = await createUser(db, 'member@example.test', 'Member');
  buyer = await createUser(db, 'buyer@example.test', 'Buyer');
  await db.query(`insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
                  values ($1, $2, now() - interval '1 day', now() + interval '20 days', $3, 'test')`, [member, ids.planId, admin]);
  await db.query(`insert into public.entitlements (user_id, course_id, granted_by, reason) values ($1, $2, $3, 'test')`, [buyer, ids.courseId, admin]);
});

describe('questions and answers', () => {
  it('shows every open question in posting order, without the right answer', async () => {
    const first = await post('Where does the stop go?');
    await age(first, 2);
    await post('What is a higher low?');
    const t = await today(member);
    expect(t.locked).toBe(false);
    expect(t.questions.map((q) => q.question)).toEqual(['Where does the stop go?', 'What is a higher low?']);
    expect(t.questions.every((q) => q.correct === null && q.why === null && q.choice === null)).toBe(true);
  });

  it('reveals the answer only after answering, and keeps the first answer', async () => {
    const id = await post('Where does the stop go?');
    expect(await answer(member, id, 1)).toEqual({ choice: 1, correct: 2, why: 'The idea is wrong there.' });
    expect(await answer(member, id, 2)).toMatchObject({ choice: 1 });
    expect((await today(member)).questions[0]).toMatchObject({ choice: 1, correct: 2 });
    expect(await list(true)).toMatchObject([{ id, answers: 1, right_answers: 0, total: 1 }]);
  });

  it('is locked without an active membership, also for course buyers and after the membership ends', async () => {
    const id = await post('Where does the stop go?');
    expect(await today(buyer)).toEqual({ locked: true, questions: [] });
    expect(await failure(answer(buyer, id, 2))).toMatch(/membership_required/);
    await db.query(`update public.memberships set starts_at = now() - interval '40 days', ends_at = now() - interval '1 minute' where user_id = $1`, [member]);
    expect(await today(member)).toEqual({ locked: true, questions: [] });
    expect(await failure(answer(member, id, 2))).toMatch(/membership_required/);
  });

  it('gives nobody the tables directly, and visitors nothing at all', async () => {
    await post('Where does the stop go?');
    for (const actor of [user(member), adminCtx(), { role: 'anon' as const }]) {
      expect(await failure(as(db, actor, (tx) => tx.query(`select correct from public.qa_questions`)))).toMatch(/permission denied/);
      expect(await failure(as(db, actor, (tx) => tx.query(`select * from public.qa_answers`)))).toMatch(/permission denied/);
    }
    expect(await failure(call({ role: 'anon' }, 'public.qa_today()'))).toMatch(/permission denied/);
  });

  it('closes after 24 hours, and can be posted again for everyone', async () => {
    const id = await post('Where does the stop go?');
    await answer(member, id, 2);
    await age(id, 24);
    expect((await today(member)).questions).toEqual([]);
    expect(await failure(answer(member, id, 2))).toMatch(/question_closed/);
    expect(await list(true)).toEqual([]);
    expect(await list(false)).toMatchObject([{ id, answers: 1, right_answers: 1 }]);
    await call(adminCtx(), 'public.admin_repost_question($1)', [id]);
    expect((await today(member)).questions).toMatchObject([{ id, choice: null }]);
    expect(await failure(call(adminCtx(), 'public.admin_repost_question($1)', [id]))).toMatch(/question_not_found/); // already open
  });

  it('lets staff fix wording any time, but not the answers once somebody answered', async () => {
    const id = await post('Where does the stop go?');
    await post('Where does it go?', ['Up', 'Down'], 1, id);
    await answer(member, id, 1);
    await post('Where does the stop go now?', ['Up', 'Down'], 1, id);
    expect((await today(member)).questions[0]!.question).toBe('Where does the stop go now?');
    expect(await failure(post('Where does it go?', ['Up', 'Down'], 2, id))).toMatch(/question_answered/);
  });

  it('refuses bad questions, members and staff without two-step verification', async () => {
    expect(await failure(post('?'))).toMatch(/question_invalid/);
    expect(await failure(post('Only one answer?', ['Yes'], 1))).toMatch(/options_invalid/);
    expect(await failure(post('No right answer?', ['Yes', 'No'], 3))).toMatch(/options_invalid/);
    expect(await failure(post('The same answer twice?', ['Yes', ' yes '], 1))).toMatch(/options_invalid/);
    expect(await failure(post('An empty answer?', ['Yes', ' '], 1))).toMatch(/options_invalid/);
    for (const actor of [user(member), user(admin)]) {
      expect(await failure(post('May I post?', ['Yes', 'No'], 1, null, actor))).toMatch(/forbidden/);
      expect(await failure(as(db, actor, (tx) => tx.query(`select * from public.admin_questions(true)`)))).toMatch(/forbidden/);
    }
    const id = await post('Where does the stop go?');
    expect(await failure(call(user(member), 'public.admin_delete_question($1)', [id]))).toMatch(/forbidden/);
    expect(await failure(answer(member, id, 9))).toMatch(/choice_invalid/);
    await call(adminCtx(), 'public.admin_delete_question($1)', [id]);
    expect(await list(true)).toEqual([]);
  });
});

describe('trailers', () => {
  const rows = async (actor: Actor) => (await as(db, actor, (tx) => tx.query<{ course_id: string | null; video_path: string }>(`select course_id, video_path from public.trailers order by course_id nulls first`))).rows;
  const add = (actor: Actor, course: string | null, path = 'files/a.mp4') => as(db, actor, (tx) => tx.query(`insert into public.trailers (course_id, video_path, duration_seconds) values ($1, $2, 15)`, [course, path]));

  it('starts with one home trailer; only published courses show theirs', async () => {
    expect(await rows({ role: 'anon' })).toEqual([{ course_id: null, video_path: '/media/trailers/home.mp4' }]);
    await add(adminCtx(), ids.courseId);
    await add(adminCtx(), ids.draftCourseId, 'files/b.mp4');
    expect((await rows(user(buyer))).map((r) => r.course_id)).toEqual([null, ids.courseId]);
    expect(await rows(adminCtx())).toHaveLength(3);
  });

  it('hides the home trailer when it is switched off', async () => {
    await as(db, adminCtx(), (tx) => tx.query(`update public.trailers set enabled = false where course_id is null`));
    expect(await rows(user(buyer))).toEqual([]);
  });

  it('allows one per place, safe paths only, and staff only', async () => {
    expect(await failure(add(adminCtx(), null))).toMatch(/trailers_one_home/);
    expect(await failure(add(adminCtx(), ids.courseId, 'files/../x.mp4'))).toMatch(/check constraint/);
    expect(await failure(add(adminCtx(), ids.courseId, 'https://elsewhere.test/x.mp4'))).toMatch(/check constraint/);
    for (const actor of [user(member), user(admin)]) expect(await failure(add(actor, ids.courseId))).toMatch(/row-level security/);
    expect(await failure(add({ role: 'anon' }, ids.courseId))).toMatch(/permission denied/);
    const upload = (actor: Actor) => as(db, actor, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('trailers', 'files/a.mp4')`));
    expect(await failure(upload(user(member)))).toMatch(/row-level security/);
    await upload(adminCtx());
  });
});
