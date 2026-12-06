-- Video Library (owner approval, 2026-12-06).
--
-- Membership videos published continuously, apart from structured courses. Each video carries its own
-- access rule, a publish date and an optional expiry date. Members see every published video in the
-- library (locked ones with the reason); the file itself is only signed by get-signed-media after
-- authorize_media('video', id) passes private.can_watch_video(). Course access is unchanged.
--
-- Access rules:
--   all_members           any active signed-in account
--   membership            an active membership (any plan)
--   course_buyers         a valid entitlement (purchase or admin grant) for course_id; membership does not count
--   membership_or_course  either of the above
-- When a membership ends, membership videos lock; course entitlements are untouched.

create type public.video_category as enum
  ('tutorial', 'strategy', 'highlight', 'market_review', 'mentorship', 'risk_management', 'psychology');
create type public.video_access as enum ('all_members', 'membership', 'course_buyers', 'membership_or_course');

create table public.videos (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(btrim(title)) between 3 and 160),
  description      text not null default '' check (char_length(description) <= 4000),
  category         public.video_category not null,
  access           public.video_access not null default 'membership',
  course_id        uuid references public.courses (id) on delete restrict,
  object_path      text check (object_path is null or object_path ~ '^videos/[A-Za-z0-9._/-]{1,200}$'),
  thumbnail_path   text check (thumbnail_path is null or thumbnail_path ~ '^video-thumbs/[A-Za-z0-9._/-]{1,200}$'),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400),
  publish_at       timestamptz,               -- null: draft
  expires_at       timestamptz,               -- null: never
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((access in ('course_buyers', 'membership_or_course')) = (course_id is not null)),
  check (expires_at is null or publish_at is null or expires_at > publish_at)
);
create index videos_publish_idx on public.videos (publish_at desc);
create index videos_category_idx on public.videos (category, publish_at desc);

-- Watch history and resume position, one row per member and video.
create table public.video_progress (
  user_id          uuid not null references auth.users (id) on delete cascade,
  video_id         uuid not null references public.videos (id) on delete cascade,
  position_seconds integer not null default 0 check (position_seconds between 0 and 86400),
  completed_at     timestamptz,
  updated_at       timestamptz not null default now(),
  primary key (user_id, video_id)
);
create index video_progress_recent_idx on public.video_progress (user_id, updated_at desc);

create table public.video_bookmarks (
  user_id    uuid not null references auth.users (id) on delete cascade,
  video_id   uuid not null references public.videos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create trigger touch_updated_at before update on public.videos
  for each row execute function private.touch_updated_at();
create trigger touch_updated_at before update on public.video_progress
  for each row execute function private.touch_updated_at();
create trigger audit_row after insert or update or delete on public.videos
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------- access
create or replace function private.video_is_live(p_publish timestamptz, p_expires timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_publish is not null and p_publish <= now() and (p_expires is null or p_expires > now())
$$;

create or replace function private.has_course_entitlement(p_uid uuid, p_course_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entitlements e
     where e.user_id = p_uid and e.course_id = p_course_id and e.revoked_at is null
       and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))
$$;

create or replace function private.can_watch_video(p_uid uuid, p_video_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(p_uid) and exists (
    select 1 from public.videos v
     where v.id = p_video_id and private.video_is_live(v.publish_at, v.expires_at)
       and case v.access
             when 'all_members' then true
             when 'membership' then private.has_active_membership(p_uid, 'any')
             when 'course_buyers' then private.has_course_entitlement(p_uid, v.course_id)
             when 'membership_or_course' then private.has_active_membership(p_uid, 'any')
                                             or private.has_course_entitlement(p_uid, v.course_id)
           end)
$$;

-- Computed column for PostgREST: select('*, can_watch') tells the client whether a video is locked.
create or replace function public.can_watch(v public.videos) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or private.can_watch_video(auth.uid(), v.id)
$$;

-- Media signing: add library videos to the kinds get-signed-media understands.
create or replace function public.authorize_media(p_kind text, p_id uuid)
returns table (bucket text, object_path text, media_type text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_kind = 'lesson' then
    return query
      select a.bucket, a.object_path, a.media_type from public.lesson_assets a
       where a.lesson_id = p_id
         and (private.is_admin() or private.can_access_lesson(auth.uid(), p_id));
  elsif p_kind = 'trade_chart' then
    return query
      select 'trade-charts'::text, t.chart_path, 'image'::text from public.trade_posts t
       where t.id = p_id and t.chart_path is not null
         and (private.is_admin()
              or (private.trade_is_visible(t.published_at, t.expires_at) and private.can_view_trades(auth.uid())));
  elsif p_kind = 'video' then
    return query
      select 'library-media'::text, v.object_path, 'video'::text from public.videos v
       where v.id = p_id and v.object_path is not null
         and (private.is_admin() or private.can_watch_video(auth.uid(), p_id));
  end if;
end $$;

-- ---------------------------------------------------------------- RLS
alter table public.videos enable row level security;
alter table public.video_progress enable row level security;
alter table public.video_bookmarks enable row level security;

grant select, insert, update, delete on public.videos to authenticated;
grant select, delete on public.video_progress to authenticated;
grant insert (user_id, video_id, position_seconds, completed_at) on public.video_progress to authenticated;
-- Upserts (PostgREST) set every column sent, keys included; RLS still pins user_id to the caller.
grant update (user_id, video_id, position_seconds, completed_at) on public.video_progress to authenticated;
grant select, insert, delete on public.video_bookmarks to authenticated;

-- Published, unexpired videos are listed to active accounts (locked or not); drafts only to admins.
create policy videos_read on public.videos for select to authenticated
  using (private.is_admin() or (private.is_active_user(auth.uid()) and private.video_is_live(publish_at, expires_at)));
create policy videos_admin_insert on public.videos for insert to authenticated
  with check (private.is_admin() and created_by = auth.uid());
create policy videos_admin_update on public.videos for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy videos_admin_delete on public.videos for delete to authenticated
  using (private.is_admin());

-- Progress can only be recorded for videos the member may watch.
create policy video_progress_own_read on public.video_progress for select to authenticated
  using (user_id = auth.uid());
create policy video_progress_own_insert on public.video_progress for insert to authenticated
  with check (user_id = auth.uid() and private.can_watch_video(auth.uid(), video_id));
create policy video_progress_own_update on public.video_progress for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and private.can_watch_video(auth.uid(), video_id));
create policy video_progress_own_delete on public.video_progress for delete to authenticated
  using (user_id = auth.uid());

-- Members may save any video they can see in the library, locked or not.
create policy video_bookmarks_own_read on public.video_bookmarks for select to authenticated
  using (user_id = auth.uid());
create policy video_bookmarks_own_insert on public.video_bookmarks for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.videos v where v.id = video_id));
create policy video_bookmarks_own_delete on public.video_bookmarks for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('library-media', 'library-media', false, 209715200, array['video/mp4', 'video/webm'])
on conflict (id) do nothing;
create policy "admins manage library media" on storage.objects for all to authenticated
  using (bucket_id = 'library-media' and private.is_admin())
  with check (bucket_id = 'library-media' and private.is_admin());
-- Thumbnails live in the public-assets bucket under video-thumbs/ (already admin-writable, publicly readable).

-- ---------------------------------------------------------------- grants
revoke all on function public.can_watch(public.videos) from public, anon;
grant execute on function public.can_watch(public.videos) to authenticated;
revoke all on function public.authorize_media(text, uuid) from public;
grant execute on function public.authorize_media(text, uuid) to anon, authenticated, service_role;
revoke all on all functions in schema private from public;
grant execute on function private.payment_code(uuid) to authenticated;
grant execute on function
  private.trade_is_visible(timestamptz, timestamptz), private.can_view_trades(uuid), private.can_use_community(uuid),
  private.is_blocked_by_me(uuid), private.video_is_live(timestamptz, timestamptz), private.can_watch_video(uuid, uuid)
  to anon, authenticated;
