-- 1. Questions and answers: staff post multiple-choice questions, members with an active membership answer them,
--    and each one closes 24 hours after it was posted. The right answer leaves the database only after a member answers.
-- 2. Trailers: one for the home of people without a membership, and one for each course. Trailers are public on purpose.

-- ---------------------------------------------------------------- questions
create table public.qa_questions (
  id         uuid primary key default gen_random_uuid(),
  question   text not null check (char_length(question) between 3 and 300),
  options    text[] not null check (cardinality(options) between 2 and 6),
  correct    smallint not null,
  why        text not null default '' check (char_length(why) <= 600),
  posted_at  timestamptz not null default now(),
  round      integer not null default 1,     -- goes up each time it is posted again, so everyone can answer again
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (correct between 1 and cardinality(options))
);
create index qa_questions_posted_idx on public.qa_questions (posted_at, id);

create table public.qa_answers (
  question_id uuid not null references public.qa_questions (id) on delete cascade,
  round       integer not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  choice      smallint not null,
  is_correct  boolean not null,
  answered_at timestamptz not null default now(),
  primary key (question_id, round, user_id)
);
create index qa_answers_user_idx on public.qa_answers (user_id);

alter table public.qa_questions enable row level security;
alter table public.qa_answers enable row level security;
-- No direct access for anyone: the functions below decide what each caller sees.
revoke all on public.qa_questions, public.qa_answers from public, anon, authenticated;
create trigger audit_row after insert or update or delete on public.qa_questions for each row execute function private.audit_row();
create trigger touch_updated_at before update on public.qa_questions for each row execute function private.touch_updated_at();

create function private.qa_is_open(p_posted_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_posted_at <= now() and p_posted_at > now() - interval '24 hours'
$$;

-- Today's questions for the caller. Without an active membership only {"locked": true}.
create function public.qa_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.has_active_membership(auth.uid(), 'any') then
    return jsonb_build_object('locked', true, 'questions', '[]'::jsonb);
  end if;
  return jsonb_build_object('locked', false, 'questions', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', q.id, 'question', q.question, 'options', to_jsonb(q.options), 'closes_at', q.posted_at + interval '24 hours',
             'choice', a.choice,
             'correct', case when a.choice is not null then q.correct end,
             'why', case when a.choice is not null then q.why end) order by q.posted_at, q.id), '[]'::jsonb)
      from public.qa_questions q
      left join public.qa_answers a on a.question_id = q.id and a.round = q.round and a.user_id = auth.uid()
     where private.qa_is_open(q.posted_at)));
end $$;

-- One answer per person. Sending it again returns the first result. Errors: membership_required, question_closed, choice_invalid.
create function public.answer_question(p_id uuid, p_choice integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_q public.qa_questions;
  v_choice smallint;
begin
  if auth.uid() is null or not private.has_active_membership(auth.uid(), 'any') then raise exception 'membership_required'; end if;
  select * into v_q from public.qa_questions where id = p_id for share;
  if not found or not private.qa_is_open(v_q.posted_at) then raise exception 'question_closed'; end if;
  if p_choice is null or p_choice not between 1 and cardinality(v_q.options) then raise exception 'choice_invalid'; end if;
  insert into public.qa_answers (question_id, round, user_id, choice, is_correct)
  values (v_q.id, v_q.round, auth.uid(), p_choice, p_choice = v_q.correct) on conflict do nothing;
  select choice into v_choice from public.qa_answers where question_id = v_q.id and round = v_q.round and user_id = auth.uid();
  return jsonb_build_object('choice', v_choice, 'correct', v_q.correct, 'why', v_q.why);
end $$;

-- Staff list: the open ones in the order members see them, or the removed ones, newest first.
create function public.admin_questions(p_open boolean, p_limit integer default 20, p_offset integer default 0)
returns table (id uuid, question text, options text[], correct smallint, why text, posted_at timestamptz, answers bigint, right_answers bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return query
    select q.id, q.question, q.options, q.correct, q.why, q.posted_at,
           (select count(*) from public.qa_answers a where a.question_id = q.id and a.round = q.round),
           (select count(*) from public.qa_answers a where a.question_id = q.id and a.round = q.round and a.is_correct),
           count(*) over ()
      from public.qa_questions q
     where private.qa_is_open(q.posted_at) = coalesce(p_open, true)
     order by case when p_open then q.posted_at end, q.posted_at desc, q.id
     limit least(greatest(coalesce(p_limit, 20), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Posts a new question, or changes one. Errors: forbidden, question_invalid, options_invalid, question_not_found, question_answered.
create function public.admin_save_question(p_id uuid, p_question text, p_options text[], p_correct integer, p_why text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_options text[] := array(select btrim(o.v) from unnest(coalesce(p_options, '{}')) with ordinality o(v, n) order by o.n);
  v_old public.qa_questions;
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  if char_length(btrim(coalesce(p_question, ''))) not between 3 and 300 or char_length(btrim(coalesce(p_why, ''))) > 600 then raise exception 'question_invalid'; end if;
  if cardinality(v_options) not between 2 and 6 or p_correct is null or p_correct not between 1 and cardinality(v_options)
     or exists (select 1 from unnest(v_options) o where o is null or char_length(o) not between 1 and 200)
     or (select count(distinct lower(o)) from unnest(v_options) o) <> cardinality(v_options) then raise exception 'options_invalid'; end if;

  if p_id is null then
    insert into public.qa_questions (question, options, correct, why, created_by)
    values (btrim(p_question), v_options, p_correct, btrim(coalesce(p_why, '')), auth.uid()) returning id into v_id;
    return v_id;
  end if;
  select * into v_old from public.qa_questions where id = p_id for update;
  if not found then raise exception 'question_not_found'; end if;
  -- Results already given must stay true, so the answers are fixed once somebody has answered.
  if (v_old.options, v_old.correct) is distinct from (v_options, p_correct::smallint)
     and exists (select 1 from public.qa_answers where question_id = p_id and round = v_old.round) then
    if private.qa_is_open(v_old.posted_at) then raise exception 'question_answered'; end if;
    v_old.round := v_old.round + 1;
  end if;
  update public.qa_questions set question = btrim(p_question), options = v_options, correct = p_correct, why = btrim(coalesce(p_why, '')),
         round = v_old.round where id = p_id;
  return p_id;
end $$;

-- Puts a removed question back for another 24 hours; everyone can answer it again.
create function public.admin_repost_question(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.qa_questions set posted_at = now(), round = round + 1
   where id = p_id and not private.qa_is_open(posted_at);
  if not found then raise exception 'question_not_found'; end if;
end $$;

create function public.admin_delete_question(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  delete from public.qa_questions where id = p_id;
  if not found then raise exception 'question_not_found'; end if;
end $$;

-- ---------------------------------------------------------------- trailers
create table public.trailers (
  id               uuid primary key default gen_random_uuid(),
  course_id        uuid unique references public.courses (id) on delete cascade,  -- null: the home trailer
  video_path       text not null check (video_path ~ '^(/media/trailers|files)/[A-Za-z0-9._-]{1,120}\.(mp4|webm)$'),
  poster_path      text check (poster_path ~ '^(/media/trailers|files)/[A-Za-z0-9._-]{1,120}\.(webp|jpg|jpeg|png)$'),
  duration_seconds integer not null check (duration_seconds between 1 and 60),
  enabled          boolean not null default true,
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index trailers_one_home on public.trailers ((course_id is null)) where course_id is null;
create trigger audit_row after insert or update or delete on public.trailers for each row execute function private.audit_row();
create trigger touch_updated_at before update on public.trailers for each row execute function private.touch_updated_at();
alter table public.trailers enable row level security;
revoke all on public.trailers from public, anon, authenticated;
grant select on public.trailers to anon, authenticated;
grant insert, update, delete on public.trailers to authenticated;
create policy trailers_read on public.trailers for select to anon, authenticated
  using (enabled and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.status = 'published')));
create policy trailers_admin on public.trailers for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- A path starting with "/media/" ships with the website; "files/..." is in this public bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('trailers', 'trailers', true, 20971520, array['video/mp4', 'video/webm', 'image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
create policy "admins manage trailers" on storage.objects for all to authenticated
  using (bucket_id = 'trailers' and private.is_admin()) with check (bucket_id = 'trailers' and private.is_admin());

insert into public.trailers (course_id, video_path, poster_path, duration_seconds) values
  (null, '/media/trailers/home.mp4', '/media/trailers/home.webp', 15);

-- ---------------------------------------------------------------- grants
revoke all on function private.qa_is_open(timestamptz) from public;
revoke all on function public.qa_today(), public.answer_question(uuid, integer), public.admin_questions(boolean, integer, integer),
  public.admin_save_question(uuid, text, text[], integer, text), public.admin_repost_question(uuid), public.admin_delete_question(uuid) from public, anon;
grant execute on function public.qa_today(), public.answer_question(uuid, integer), public.admin_questions(boolean, integer, integer),
  public.admin_save_question(uuid, text, text[], integer, text), public.admin_repost_question(uuid), public.admin_delete_question(uuid) to authenticated;
