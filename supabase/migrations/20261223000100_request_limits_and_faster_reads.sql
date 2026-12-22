-- 1. Request limits for the Edge Functions (ADR 0012): signed media links and first sign-in setup.
-- 2. Faster reads: caller checks in the busiest policies run once per query instead of once per row.
--    The conditions themselves are unchanged.
-- 3. Indexes for the two progress tables, which grow with members x lessons.

-- ---------------------------------------------------------------- 1. request limits
-- One counter per caller and time window. `bucket` holds a keyed hash, never an IP address or an email.
create table private.rate_limits (
  bucket       text not null check (char_length(bucket) between 1 and 128),
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (bucket, window_start)
);
create index rate_limits_window_idx on private.rate_limits (window_start);
revoke all on private.rate_limits from public, anon, authenticated;

-- Counts one request; false means the caller is over the limit. Atomic, so parallel requests cannot slip through.
create function public.take_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  if p_limit < 1 or p_window_seconds not between 1 and 86400 then raise exception 'invalid_rate_limit'; end if;
  insert into private.rate_limits as r (bucket, window_start)
  values (p_bucket, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  -- Old windows are cleared now and then rather than on every request.
  if random() < 0.01 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end $$;
revoke all on function public.take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------- 2. faster reads
alter policy courses_public_read on public.courses
  using (status = 'published' or (select private.is_admin()));
alter policy courses_admin_write on public.courses
  using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy chapters_public_read on public.chapters
  using ((select private.is_admin()) or exists (select 1 from public.courses c where c.id = course_id and c.status = 'published'));
alter policy chapters_admin_write on public.chapters
  using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy lessons_public_read on public.lessons
  using ((select private.is_admin()) or (status = 'published' and exists (
    select 1 from public.chapters ch join public.courses c on c.id = ch.course_id
    where ch.id = chapter_id and c.status = 'published')));
alter policy lessons_admin_write on public.lessons
  using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy videos_read on public.videos
  using ((select private.is_admin()) or ((select private.is_active_user(auth.uid())) and private.video_is_live(publish_at, expires_at)));
alter policy chart_library_read on public.chart_library
  using ((select private.is_admin())
         or ((select private.is_active_user(auth.uid())) and published_at is not null and published_at <= now()));

-- ---------------------------------------------------------------- 3. indexes
create index lesson_progress_lesson_idx on public.lesson_progress (lesson_id);
create index video_progress_video_idx on public.video_progress (video_id);
