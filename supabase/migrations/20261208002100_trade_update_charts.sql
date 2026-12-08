-- Outcome/update chart attachments for Before / After journal comparison.
-- Stored in the existing private trade-charts bucket and served via authorize_media('trade_update_chart', update_id).

alter table public.trade_updates add column if not exists chart_path text;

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
  end if;
end $$;

revoke all on function public.authorize_media(text, uuid) from public;
grant execute on function public.authorize_media(text, uuid) to anon, authenticated, service_role;

drop function if exists public.admin_record_trade_outcome(uuid, public.trade_outcome, text);

create function public.admin_record_trade_outcome(
  p_trade_id uuid,
  p_outcome public.trade_outcome,
  p_notes text,
  p_chart_path text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_trade public.trade_posts;
  v_notes text := btrim(coalesce(p_notes, ''));
  v_chart text := nullif(btrim(coalesce(p_chart_path, '')), '');
  v_update uuid;
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_outcome is null or char_length(v_notes) not between 1 and 2000 then raise exception 'invalid_trade_outcome'; end if;
  select * into v_trade from public.trade_posts where id = p_trade_id for update;
  if not found then raise exception 'trade_not_found'; end if;

  if v_trade.status = 'closed' then
    select id into v_update from public.trade_updates where trade_id = p_trade_id and kind = 'outcome'
      and outcome = p_outcome and notes = v_notes and chart_path is not distinct from v_chart
      order by created_at, id limit 1;
    if found then return v_update; end if;
  end if;
  if v_trade.status <> 'open' then raise exception 'trade_outcome_requires_open_trade'; end if;

  insert into public.trade_updates (trade_id, kind, outcome, notes, chart_path, author_id)
  values (p_trade_id, 'outcome', p_outcome, v_notes, v_chart, auth.uid()) returning id into v_update;
  update public.trade_posts set status = 'closed' where id = p_trade_id;
  return v_update;
end $$;

revoke all on function public.admin_record_trade_outcome(uuid, public.trade_outcome, text, text) from public, anon;
grant execute on function public.admin_record_trade_outcome(uuid, public.trade_outcome, text, text) to authenticated;
