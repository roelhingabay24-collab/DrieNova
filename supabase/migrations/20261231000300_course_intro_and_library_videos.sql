-- Course editor: one introduction video that is always first, lessons that can use a Video Library
-- file, and reordering in one step (ADR 0017).

-- ---------------------------------------------------------------- introduction
-- The introduction is a chapter at position 0. Every other chapter starts at 1, so anything that
-- sorts by sort_order (course page, player, progress) shows the introduction first.
alter table public.chapters add column is_intro boolean not null default false;
alter table public.chapters alter column sort_order set default 1;

-- Any course that already used position 0 or lower is renumbered from 1, in the order it shows today.
update public.chapters ch set sort_order = n.position
  from (select id, row_number() over (partition by course_id order by sort_order, created_at, id) as position
          from public.chapters
         where course_id in (select course_id from public.chapters where sort_order < 1)) n
 where n.id = ch.id;

alter table public.chapters add constraint chapters_intro_first
  check (case when is_intro then sort_order = 0 else sort_order >= 1 end);
create unique index chapters_one_intro_uidx on public.chapters (course_id) where is_intro;

-- ---------------------------------------------------------------- library videos in lessons
-- A lesson has either its own file or a library video, never both. The library file is referenced,
-- not copied: replacing it there updates the lesson, and it cannot be deleted while a lesson uses it.
alter table public.lesson_assets add column video_id uuid references public.videos (id) on delete restrict;
alter table public.lesson_assets alter column object_path drop not null;
alter table public.lesson_assets add constraint lesson_assets_one_source check (num_nonnulls(object_path, video_id) = 1);
create index lesson_assets_video_idx on public.lesson_assets (video_id) where video_id is not null;

-- Same as before except for the lesson branch. Access to a lesson is decided by the course, also when
-- the file comes from the library.
create or replace function public.authorize_media(p_kind text, p_id uuid)
returns table (bucket text, object_path text, media_type text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_kind = 'lesson' then
    return query
      select case when a.video_id is null then a.bucket else 'library-media' end,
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
      select 'library-media'::text, v.object_path, 'video'::text from public.videos v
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

-- ---------------------------------------------------------------- staff RPCs
-- Both run as the caller, so the existing admin policies still decide every write.

-- Adds a lesson together with its video. A null chapter means the introduction.
create function public.admin_add_course_video(
  p_course_id uuid, p_chapter_id uuid, p_lesson_id uuid, p_title text, p_status public.content_status, p_preview boolean,
  p_duration_seconds integer, p_video_id uuid default null, p_object_path text default null, p_media_type text default null, p_size_bytes bigint default null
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
  insert into public.lesson_assets (lesson_id, video_id, object_path, media_type, size_bytes)
  values (p_lesson_id, p_video_id, p_object_path, coalesce(p_media_type, 'video/mp4'), p_size_bytes);
  return p_lesson_id;
end $$;

-- Saves the order of every chapter and lesson. p_outline is [{"id": chapter, "lessons": [lesson, ...]}, ...]
-- without the introduction, which cannot move. It must name everything the course has, so an outline
-- from an outdated page is refused instead of undoing someone else's change.
create function public.admin_order_course(p_course_id uuid, p_outline jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  perform 1 from public.courses where id = p_course_id for update;
  if not found then raise exception 'course_not_found'; end if;

  if array(select (c ->> 'id')::uuid from jsonb_array_elements(p_outline) c order by 1)
       is distinct from array(select id from public.chapters where course_id = p_course_id and not is_intro order by 1)
     or array(select l::uuid from jsonb_array_elements(p_outline) c, jsonb_array_elements_text(c -> 'lessons') l order by 1)
       is distinct from array(select l.id from public.lessons l join public.chapters ch on ch.id = l.chapter_id
                               where ch.course_id = p_course_id and not ch.is_intro order by 1) then
    raise exception 'outline_changed';
  end if;

  update public.chapters ch set sort_order = o.n
    from jsonb_array_elements(p_outline) with ordinality o(c, n)
   where ch.id = (o.c ->> 'id')::uuid and ch.sort_order <> o.n;
  update public.lessons l set chapter_id = (o.c ->> 'id')::uuid, sort_order = i.n
    from jsonb_array_elements(p_outline) o(c), jsonb_array_elements_text(o.c -> 'lessons') with ordinality i(id, n)
   where l.id = i.id::uuid and (l.chapter_id, l.sort_order) is distinct from ((o.c ->> 'id')::uuid, i.n::integer);
end $$;

revoke all on function
  public.admin_add_course_video(uuid, uuid, uuid, text, public.content_status, boolean, integer, uuid, text, text, bigint),
  public.admin_order_course(uuid, jsonb)
  from public, anon;
grant execute on function
  public.admin_add_course_video(uuid, uuid, uuid, text, public.content_status, boolean, integer, uuid, text, text, bigint),
  public.admin_order_course(uuid, jsonb)
  to authenticated;
