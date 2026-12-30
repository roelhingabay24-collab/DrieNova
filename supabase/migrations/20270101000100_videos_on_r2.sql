-- Video files on Cloudflare R2 (ADR 0018). Supabase still decides who can watch; only the files move.
-- * bucket = 'r2' marks a file kept on R2. Files already in Supabase Storage stay where they are.
-- * Every R2 file is listed in r2_files, which is how the storage limit is enforced before an upload starts.
-- * Nothing changes until an admin sets videos_on_r2 to On.

create table public.r2_files (
  path       text primary key check (path ~ '^(courses|videos)/[A-Za-z0-9._/-]{1,200}\.(mp4|webm)$' and path !~ '\.\.'),
  size_bytes bigint not null check (size_bytes between 1 and 1073741824),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create trigger audit_row after insert or update or delete on public.r2_files for each row execute function private.audit_row();
alter table public.r2_files enable row level security;
revoke all on public.r2_files from public, anon, authenticated;
grant select on public.r2_files to authenticated;
grant select, delete on public.r2_files to service_role;
create policy r2_files_admin_read on public.r2_files for select to authenticated using ((select private.is_admin()));

alter table public.videos add column bucket text not null default 'library-media' check (bucket in ('library-media', 'r2'));
alter table public.lesson_assets drop constraint lesson_assets_bucket_check;
alter table public.lesson_assets add constraint lesson_assets_bucket_check check (bucket in ('course-media', 'public-previews', 'r2'));

insert into public.settings (key, value, description) values
  ('videos_on_r2', 'false', 'When on, new videos are uploaded to Cloudflare R2. Videos already uploaded keep playing from where they are.'),
  ('r2_limit_gb', '9', 'New uploads to R2 stop at this total size, in GB. Cloudflare charges above 10 GB (1 to 1000).')
on conflict (key) do nothing;
alter table public.settings add constraint settings_r2_values check (case key
  when 'videos_on_r2' then jsonb_typeof(value) = 'boolean'
  when 'r2_limit_gb' then case when jsonb_typeof(value) = 'number'
    then (value #>> '{}')::numeric between 1 and 1000 and (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric) else false end
  else true end);

-- ---------------------------------------------------------------- R2 files
create function private.r2_in_use(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.videos where bucket = 'r2' and object_path = p_path)
      or exists (select 1 from public.lesson_assets where bucket = 'r2' and object_path = p_path)
$$;

-- What the upload forms need to know. GB here is 1,000,000,000 bytes, the smaller of the two meanings.
create function public.admin_video_storage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object('on_r2', private.setting_bool('videos_on_r2', false),
    'used_bytes', (select coalesce(sum(size_bytes), 0) from public.r2_files),
    'limit_bytes', private.setting_int('r2_limit_gb', 9)::bigint * 1000000000);
end $$;

-- Counts a file against the limit before its upload link is made. The link is signed for exactly this size.
create function public.admin_reserve_r2_file(p_path text, p_size_bytes bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  if not private.setting_bool('videos_on_r2', false) then raise exception 'r2_off'; end if;
  if p_size_bytes is null or p_size_bytes not between 1 and 1073741824 then raise exception 'r2_file_too_large'; end if;
  -- One at a time, so two uploads together cannot pass the limit.
  perform pg_advisory_xact_lock(hashtext('r2_files'));
  if (select coalesce(sum(size_bytes), 0) from public.r2_files) + p_size_bytes > private.setting_int('r2_limit_gb', 9)::bigint * 1000000000 then
    raise exception 'r2_full';
  end if;
  insert into public.r2_files (path, size_bytes, created_by) values (p_path, p_size_bytes, auth.uid());
end $$;

-- True when staff may delete this file: it is one of ours and nothing uses it.
create function public.admin_r2_deletable(p_path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  return exists (select 1 from public.r2_files where path = p_path) and not private.r2_in_use(p_path);
end $$;

-- Uploads that were never saved, and files that were replaced. The edge function deletes a few at a time.
create function public.unused_r2_files() returns setof text
language sql stable security definer set search_path = '' as $$
  select path from public.r2_files where created_at < now() - interval '1 day' and not private.r2_in_use(path) order by created_at limit 5
$$;

-- ---------------------------------------------------------------- playback
-- Same as before, except that a video says which store holds its file.
create or replace function public.authorize_media(p_kind text, p_id uuid)
returns table (bucket text, object_path text, media_type text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_kind = 'lesson' then
    return query
      select case when a.video_id is null then a.bucket else v.bucket end,
             coalesce(a.object_path, v.object_path),
             case when a.video_id is null then a.media_type when v.object_path like '%.webm' then 'video/webm' else 'video/mp4' end
        from public.lesson_assets a
        left join public.videos v on v.id = a.video_id
       where a.lesson_id = p_id and coalesce(a.object_path, v.object_path) is not null
         and (private.is_admin() or private.can_access_lesson(auth.uid(), p_id));
  elsif p_kind = 'trade_chart' then
    return query
      select 'trade-charts'::text, t.chart_path, 'image'::text from public.trade_posts t
       where t.id = p_id and t.chart_path is not null
         and (private.is_admin()
              or (private.trade_is_visible(t.published_at, t.expires_at) and private.can_view_trades(auth.uid())));
  elsif p_kind = 'trade_update_chart' then
    return query
      select 'trade-charts'::text, u.chart_path, 'image'::text
        from public.trade_updates u
        join public.trade_posts t on t.id = u.trade_id
       where u.id = p_id and u.chart_path is not null
         and (private.is_admin()
              or (private.trade_is_visible(t.published_at, t.expires_at) and private.can_view_trades(auth.uid())));
  elsif p_kind = 'video' then
    return query
      select v.bucket, v.object_path, 'video'::text from public.videos v
       where v.id = p_id and v.object_path is not null
         and (private.is_admin() or private.can_watch_video(auth.uid(), p_id));
  elsif p_kind = 'library_chart' then
    return query
      select 'chart-library'::text, c.image_path, 'image'::text from public.chart_library c
       where c.id = p_id
         and (private.is_admin()
              or (c.published_at is not null and c.published_at <= now()
                  and private.has_active_membership(auth.uid(), 'any')));
  end if;
end $$;

-- ---------------------------------------------------------------- course editor
-- Same as before, with the store of an uploaded file. The default keeps the current website working.
drop function public.admin_add_course_video(uuid, uuid, uuid, text, public.content_status, boolean, integer, uuid, text, text, bigint);
create function public.admin_add_course_video(
  p_course_id uuid, p_chapter_id uuid, p_lesson_id uuid, p_title text, p_status public.content_status, p_preview boolean,
  p_duration_seconds integer, p_video_id uuid default null, p_object_path text default null, p_media_type text default null, p_size_bytes bigint default null,
  p_bucket text default 'course-media'
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_chapter uuid := p_chapter_id;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  -- One editor at a time per course: keeps positions unique and allows only one introduction.
  perform 1 from public.courses where id = p_course_id for update;
  if not found then raise exception 'course_not_found'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 then raise exception 'title_invalid'; end if;
  if num_nonnulls(p_video_id, p_object_path) <> 1 then raise exception 'video_missing'; end if;
  if p_video_id is not null and not exists (select 1 from public.videos where id = p_video_id and object_path is not null) then
    raise exception 'video_missing';
  end if;
  if p_object_path is not null and p_object_path not like 'courses/' || p_course_id || '/' || p_lesson_id || '/%' then
    raise exception 'video_missing';
  end if;

  if v_chapter is null then
    select id into v_chapter from public.chapters where course_id = p_course_id and is_intro;
    if v_chapter is null then
      insert into public.chapters (course_id, title, sort_order, is_intro) values (p_course_id, 'Introduction', 0, true) returning id into v_chapter;
    elsif exists (select 1 from public.lessons where chapter_id = v_chapter) then
      raise exception 'intro_exists';
    end if;
  elsif not exists (select 1 from public.chapters where id = v_chapter and course_id = p_course_id and not is_intro) then
    raise exception 'chapter_not_found';
  end if;

  insert into public.lessons (id, chapter_id, title, sort_order, is_preview, duration_seconds, status)
  values (p_lesson_id, v_chapter, btrim(p_title),
          (select coalesce(max(sort_order), 0) + 1 from public.lessons where chapter_id = v_chapter),
          coalesce(p_preview, false), nullif(p_duration_seconds, 0), p_status);
  insert into public.lesson_assets (lesson_id, bucket, video_id, object_path, media_type, size_bytes)
  values (p_lesson_id, case when p_video_id is null then p_bucket else 'course-media' end, p_video_id, p_object_path, coalesce(p_media_type, 'video/mp4'), p_size_bytes);
  return p_lesson_id;
end $$;

revoke all on function private.r2_in_use(text) from public;
revoke all on function public.unused_r2_files() from public, anon, authenticated;
grant execute on function public.unused_r2_files() to service_role;
revoke all on function public.admin_video_storage(), public.admin_reserve_r2_file(text, bigint), public.admin_r2_deletable(text),
  public.admin_add_course_video(uuid, uuid, uuid, text, public.content_status, boolean, integer, uuid, text, text, bigint, text) from public, anon;
grant execute on function public.admin_video_storage(), public.admin_reserve_r2_file(text, bigint), public.admin_r2_deletable(text),
  public.admin_add_course_video(uuid, uuid, uuid, text, public.content_status, boolean, integer, uuid, text, text, bigint, text) to authenticated;
