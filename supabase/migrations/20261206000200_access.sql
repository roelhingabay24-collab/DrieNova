-- Access control: helper predicates, integrity triggers, audit triggers, grants and RLS.
-- Model: deny by default. Table privileges are revoked from anon/authenticated and re-granted
-- narrowly (including column-level UPDATE), then RLS policies restrict rows.
-- Admin capability requires an admin/owner role AND an MFA-verified session (JWT aal = aal2).

-- ---------------------------------------------------------------- predicates (SECURITY DEFINER, fixed search_path)
create or replace function private.setting_int(p_key text, p_default integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::integer from public.settings where key = p_key), p_default)
$$;

create or replace function private.setting_bool(p_key text, p_default boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.settings where key = p_key), p_default)
$$;

create or replace function private.is_active_user(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_uid is not null and exists (select 1 from public.profiles where id = p_uid and status = 'active')
$$;

create or replace function private.has_role(p_role public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = p_role)
$$;

-- Admin/owner only counts when the session passed MFA (aal2) and the account is active.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and private.is_active_user(auth.uid())
     and exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin', 'owner'))
$$;

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and private.is_active_user(auth.uid())
     and exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'owner')
$$;

-- p_feature: 'any' | 'trades' | 'community'
create or replace function private.has_active_membership(p_uid uuid, p_feature text default 'any') returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(p_uid) and exists (
    select 1
    from public.memberships m
    join public.plans p on p.id = m.plan_id
    where m.user_id = p_uid
      and m.revoked_at is null
      and m.starts_at <= now() and m.ends_at > now()
      and (p_feature = 'any'
           or (p_feature = 'trades' and p.includes_trade_feed)
           or (p_feature = 'community' and p.includes_community))
  )
$$;

create or replace function private.can_access_course(p_uid uuid, p_course_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(p_uid) and (
    exists (
      select 1 from public.entitlements e
      where e.user_id = p_uid and e.course_id = p_course_id
        and e.revoked_at is null
        and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
    )
    or exists (
      select 1
      from public.memberships m
      join public.plan_courses pc on pc.plan_id = m.plan_id
      where m.user_id = p_uid and pc.course_id = p_course_id
        and m.revoked_at is null
        and m.starts_at <= now() and m.ends_at > now()
    )
  )
$$;

-- Lesson content (video) access: published lesson in a published course, and either a preview or entitled.
create or replace function private.can_access_lesson(p_uid uuid, p_lesson_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.lessons l
    join public.chapters ch on ch.id = l.chapter_id
    join public.courses c on c.id = ch.course_id
    where l.id = p_lesson_id
      and l.status = 'published' and c.status = 'published'
      and (l.is_preview or private.can_access_course(p_uid, c.id))
  )
$$;

create or replace function private.trade_is_visible(p_published_at timestamptz, p_expires_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_published_at is not null and p_published_at <= now() and p_expires_at > now()
$$;

create or replace function private.can_view_trades(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_active_membership(p_uid, 'trades')
$$;

create or replace function private.can_use_community(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active_user(p_uid)
     and (not private.setting_bool('community_requires_membership', false)
          or private.has_active_membership(p_uid, 'community'))
$$;

create or replace function private.is_blocked_by_me(p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_author)
$$;

insert into public.settings (key, value, description) values
  ('community_requires_membership', 'false', 'When true, only members with an active plan that includes community can read and post.');

-- ---------------------------------------------------------------- audit trail
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}'::jsonb)
      into v_changes
      from jsonb_each(v_new) n
     where n.key not in ('updated_at') and (v_old -> n.key) is distinct from n.value;
    if v_changes = '{}'::jsonb then
      return new;
    end if;
  else
    v_changes := coalesce(v_new, v_old) - 'updated_at';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'key', concat_ws(':', v_row ->> 'user_id', v_row ->> 'role', v_row ->> 'plan_id', v_row ->> 'course_id')),
          v_changes,
          nullif(current_setting('drienova.audit_reason', true), ''));
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['user_roles','courses','chapters','lessons','lesson_assets','plans','plan_courses',
                           'promotions','memberships','entitlements','trade_posts','trade_updates','settings'] loop
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- profile bootstrap
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
begin
  if char_length(v_name) < 2 then
    v_name := 'Member ' || left(new.id::text, 8);
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------- integrity triggers
-- Trades: publication stamps published_at/expires_at from the current default; once published the
-- call itself (instrument, levels, rationale, window) is immutable. Changes go to trade_updates.
create or replace function private.guard_trade_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.published_at := null;
    new.expires_at := null;
    if new.status <> 'draft' then
      new.published_at := now();
      new.expires_at := now() + make_interval(days => private.setting_int('trade_visibility_days', 30));
    end if;
    return new;
  end if;

  if old.published_at is null then
    new.published_at := null;
    new.expires_at := null;
    if new.status <> 'draft' then
      new.published_at := now();
      new.expires_at := now() + make_interval(days => private.setting_int('trade_visibility_days', 30));
    end if;
    return new;
  end if;

  if new.status = 'draft' then
    raise exception 'A published trade cannot return to draft' using errcode = 'check_violation';
  end if;
  if (new.instrument, new.direction, new.timeframe, new.entry_price, new.target_prices, new.stop_price,
      new.rationale, new.chart_path, new.published_at, new.expires_at, new.created_by)
     is distinct from
     (old.instrument, old.direction, old.timeframe, old.entry_price, old.target_prices, old.stop_price,
      old.rationale, old.chart_path, old.published_at, old.expires_at, old.created_by) then
    raise exception 'Published trades are immutable; add a correction update instead' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger guard_trade_post before insert or update on public.trade_posts
  for each row execute function private.guard_trade_post();

create or replace function private.stamp_course_published() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger stamp_course_published before insert or update on public.courses
  for each row execute function private.stamp_course_published();

-- Community: authors cannot change moderation state; removed content cannot be edited; rate limits.
create or replace function private.guard_community_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
  v_count integer;
begin
  if tg_op = 'INSERT' then
    if private.is_admin() then
      return new;
    end if;
    new.moderation_status := 'visible';
    if tg_table_name = 'community_posts' then
      v_limit := private.setting_int('community_posts_per_hour', 10);
      select count(*) into v_count from public.community_posts
       where author_id = new.author_id and created_at > now() - interval '1 hour';
    else
      v_limit := private.setting_int('community_comments_per_hour', 60);
      select count(*) into v_count from public.comments
       where author_id = new.author_id and created_at > now() - interval '1 hour';
    end if;
    if v_count >= v_limit then
      raise exception 'Posting limit reached. Try again later.' using errcode = 'P0001', hint = 'rate_limited';
    end if;
    return new;
  end if;

  if private.is_admin() then
    return new;
  end if;
  if new.moderation_status is distinct from old.moderation_status then
    raise exception 'Only moderators can change moderation status' using errcode = '42501';
  end if;
  if old.moderation_status = 'removed' then
    raise exception 'Removed content cannot be edited' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger guard_community_post before insert or update on public.community_posts
  for each row execute function private.guard_community_row();
create trigger guard_comment before insert or update on public.comments
  for each row execute function private.guard_community_row();

-- Progress rows can only be written for lessons the user may watch.
create or replace function private.guard_progress() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.completed_at is not null then
    new.completed_at := old.completed_at;          -- completion is sticky
  elsif new.completed_at is not null then
    new.completed_at := now();                     -- server clock, not client clock
  end if;
  return new;
end $$;
create trigger guard_progress before insert or update on public.lesson_progress
  for each row execute function private.guard_progress();

-- ---------------------------------------------------------------- privileges
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

grant usage on schema private to anon, authenticated;
revoke all on all functions in schema private from public;
grant execute on function
  private.setting_int(text, integer), private.setting_bool(text, boolean), private.is_active_user(uuid),
  private.has_role(public.app_role), private.is_admin(), private.is_owner(),
  private.has_active_membership(uuid, text), private.can_access_course(uuid, uuid), private.can_access_lesson(uuid, uuid),
  private.trade_is_visible(timestamptz, timestamptz), private.can_view_trades(uuid), private.can_use_community(uuid),
  private.is_blocked_by_me(uuid)
  to anon, authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Public catalog
grant select on public.courses, public.chapters, public.lessons, public.plans, public.plan_courses to anon, authenticated;
-- Admin-managed content (rows restricted to admins by policy)
grant insert, update, delete on public.courses, public.chapters, public.lessons, public.lesson_assets,
  public.plans, public.plan_courses to authenticated;
grant select on public.lesson_assets to authenticated;
grant select, insert, update on public.promotions to authenticated;
grant select, insert, update on public.settings to authenticated;
-- Member-owned data
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path) on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select, insert on public.lesson_progress to authenticated;
-- user_id/lesson_id included because PostgREST upserts SET every payload column; RLS WITH CHECK pins both.
grant update (user_id, lesson_id, position_seconds, completed_at) on public.lesson_progress to authenticated;
grant select on public.orders, public.order_items, public.memberships, public.entitlements to authenticated;
grant select on public.payment_events, public.promotion_redemptions, public.audit_logs to authenticated;
-- Trades
grant select on public.trade_posts, public.trade_updates to authenticated;
grant insert (instrument, direction, timeframe, entry_price, target_prices, stop_price, rationale, chart_path, status, created_by)
  on public.trade_posts to authenticated;
grant update (instrument, direction, timeframe, entry_price, target_prices, stop_price, rationale, chart_path, status)
  on public.trade_posts to authenticated;
grant insert (trade_id, kind, outcome, notes, author_id) on public.trade_updates to authenticated;
-- Community
grant select, delete on public.community_posts, public.comments to authenticated;
grant insert (author_id, body) on public.community_posts to authenticated;
grant insert (post_id, author_id, body) on public.comments to authenticated;
grant update (body, moderation_status) on public.community_posts, public.comments to authenticated;
grant select, insert, delete on public.reactions, public.user_blocks to authenticated;
grant select, insert (reporter_id, target_type, target_id, reason) on public.reports to authenticated;
grant update (status, resolved_by) on public.reports to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------- RLS
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- profiles: members see active community profiles and their own; admins see all.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or status = 'active' or private.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or private.is_admin());

-- catalog
create policy courses_public_read on public.courses for select to anon, authenticated
  using (status = 'published' or private.is_admin());
create policy courses_admin_write on public.courses for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy chapters_public_read on public.chapters for select to anon, authenticated
  using (private.is_admin() or exists (select 1 from public.courses c where c.id = course_id and c.status = 'published'));
create policy chapters_admin_write on public.chapters for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy lessons_public_read on public.lessons for select to anon, authenticated
  using (private.is_admin() or (status = 'published' and exists (
    select 1 from public.chapters ch join public.courses c on c.id = ch.course_id
    where ch.id = chapter_id and c.status = 'published')));
create policy lessons_admin_write on public.lessons for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy lesson_assets_admin on public.lesson_assets for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy plans_public_read on public.plans for select to anon, authenticated
  using (enabled or private.is_admin());
create policy plans_admin_write on public.plans for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy plan_courses_public_read on public.plan_courses for select to anon, authenticated
  using (private.is_admin() or exists (select 1 from public.plans p where p.id = plan_id and p.enabled));
create policy plan_courses_admin_write on public.plan_courses for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- progress
create policy progress_select_own on public.lesson_progress for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
create policy progress_insert_own on public.lesson_progress for insert to authenticated
  with check (user_id = auth.uid() and private.can_access_lesson(auth.uid(), lesson_id));
create policy progress_update_own on public.lesson_progress for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and private.can_access_lesson(auth.uid(), lesson_id));

-- commerce: read own, never write from the client
create policy orders_select on public.orders for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
create policy order_items_select on public.order_items for select to authenticated
  using (private.is_admin() or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
create policy entitlements_select on public.entitlements for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
create policy payment_events_admin on public.payment_events for select to authenticated
  using (private.is_admin());
create policy redemptions_admin on public.promotion_redemptions for select to authenticated
  using (private.is_admin());
create policy promotions_admin on public.promotions for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy settings_admin on public.settings for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy audit_admin on public.audit_logs for select to authenticated
  using (private.is_admin());

-- trades: visibility window enforced on every member query, independent of membership end date.
create policy trades_member_read on public.trade_posts for select to authenticated
  using (private.is_admin()
         or (private.trade_is_visible(published_at, expires_at) and private.can_view_trades(auth.uid())));
create policy trades_admin_insert on public.trade_posts for insert to authenticated
  with check (private.is_admin() and created_by = auth.uid());
create policy trades_admin_update on public.trade_posts for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy trade_updates_read on public.trade_updates for select to authenticated
  using (private.is_admin() or exists (
    select 1 from public.trade_posts t
    where t.id = trade_id and private.trade_is_visible(t.published_at, t.expires_at)
      and private.can_view_trades(auth.uid())));
create policy trade_updates_admin_insert on public.trade_updates for insert to authenticated
  with check (private.is_admin() and author_id = auth.uid()
              and exists (select 1 from public.trade_posts t where t.id = trade_id and t.published_at is not null));

-- community
create policy posts_read on public.community_posts for select to authenticated
  using (private.is_admin()
         or author_id = auth.uid()
         or (moderation_status = 'visible' and private.can_use_community(auth.uid()) and not private.is_blocked_by_me(author_id)));
create policy posts_insert on public.community_posts for insert to authenticated
  with check (author_id = auth.uid() and private.can_use_community(auth.uid()));
create policy posts_update on public.community_posts for update to authenticated
  using (author_id = auth.uid() or private.is_admin())
  with check (author_id = auth.uid() or private.is_admin());
create policy posts_delete_own on public.community_posts for delete to authenticated
  using (author_id = auth.uid() or private.is_admin());

create policy comments_read on public.comments for select to authenticated
  using (private.is_admin()
         or author_id = auth.uid()
         or (moderation_status = 'visible' and private.can_use_community(auth.uid()) and not private.is_blocked_by_me(author_id)
             and exists (select 1 from public.community_posts p where p.id = post_id and p.moderation_status = 'visible')));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = auth.uid() and private.can_use_community(auth.uid())
              and exists (select 1 from public.community_posts p where p.id = post_id and p.moderation_status = 'visible'));
create policy comments_update on public.comments for update to authenticated
  using (author_id = auth.uid() or private.is_admin())
  with check (author_id = auth.uid() or private.is_admin());
create policy comments_delete_own on public.comments for delete to authenticated
  using (author_id = auth.uid() or private.is_admin());

create policy reactions_read on public.reactions for select to authenticated
  using (private.can_use_community(auth.uid()) or private.is_admin());
create policy reactions_insert on public.reactions for insert to authenticated
  with check (user_id = auth.uid() and private.can_use_community(auth.uid()));
create policy reactions_delete on public.reactions for delete to authenticated
  using (user_id = auth.uid());

create policy blocks_own on public.user_blocks for all to authenticated
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or private.is_admin());
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and private.is_active_user(auth.uid()));
create policy reports_admin_update on public.reports for update to authenticated
  using (private.is_admin()) with check (private.is_admin() and resolved_by = auth.uid());

create policy notifications_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
