-- Chart library (owner decisions, 2026-12-14, chart design rounds 1 and 2).
--
-- Annotated chart images for learning, shown as a tab inside the Journal. Only admins add charts.
-- Every active account sees published charts listed; only an active membership (any plan) can open
-- the image, through get-signed-media after authorize_media('library_chart', id). Members whose
-- membership ended see the entry locked with an upgrade prompt. Images live in the private
-- chart-library bucket (PNG/JPEG/WebP, 2 MB cap); the admin's browser resizes them to at most
-- 2000 px and adds a "DrieNova · Education only" watermark before upload.

create type public.chart_setup as enum ('support_resistance', 'breakout', 'trend', 'range', 'reversal');

create table public.chart_library (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(btrim(title)) between 3 and 120),
  symbol       text not null check (symbol ~ '^[A-Z0-9][A-Z0-9./:_-]{0,19}$'),
  timeframe    text not null check (timeframe in ('1m', '5m', '15m', '30m', '1H', '4H', '1D', '1W', '1M')),
  setup        public.chart_setup not null,
  note         text not null default '' check (char_length(note) <= 1000),
  image_path   text not null check (image_path ~ '^library/[A-Za-z0-9._/-]{1,200}$'),
  lesson_id    uuid references public.lessons (id) on delete set null,
  trade_id     uuid references public.trade_posts (id) on delete set null,
  published_at timestamptz,               -- null: draft, visible to admins only
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index chart_library_feed_idx on public.chart_library (published_at desc, id desc);
create index chart_library_setup_idx on public.chart_library (setup, published_at desc);
create index chart_library_symbol_idx on public.chart_library (symbol, published_at desc);
create index chart_library_lesson_idx on public.chart_library (lesson_id) where lesson_id is not null;
create index chart_library_trade_idx on public.chart_library (trade_id) where trade_id is not null;

create trigger touch_updated_at before update on public.chart_library
  for each row execute function private.touch_updated_at();
create trigger audit_row after insert or update or delete on public.chart_library
  for each row execute function private.audit_row();

-- Computed column for PostgREST: select('*, can_view_chart') tells the client whether to show the image or the lock.
create or replace function public.can_view_chart(c public.chart_library) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin()
      or (c.published_at is not null and c.published_at <= now()
          and private.has_active_membership(auth.uid(), 'any'))
$$;

-- ---------------------------------------------------------------- RLS
alter table public.chart_library enable row level security;
grant select, insert, update, delete on public.chart_library to authenticated;

create policy chart_library_read on public.chart_library for select to authenticated
  using (private.is_admin()
         or (private.is_active_user(auth.uid()) and published_at is not null and published_at <= now()));
create policy chart_library_admin_insert on public.chart_library for insert to authenticated
  with check (private.is_admin() and created_by = auth.uid());
create policy chart_library_admin_update on public.chart_library for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy chart_library_admin_delete on public.chart_library for delete to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------- media signing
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
  elsif p_kind = 'library_chart' then
    return query
      select 'chart-library'::text, c.image_path, 'image'::text from public.chart_library c
       where c.id = p_id
         and (private.is_admin()
              or (c.published_at is not null and c.published_at <= now()
                  and private.has_active_membership(auth.uid(), 'any')));
  end if;
end $$;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('chart-library', 'chart-library', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
create policy "admins manage chart library" on storage.objects for all to authenticated
  using (bucket_id = 'chart-library' and private.is_admin())
  with check (bucket_id = 'chart-library' and private.is_admin());

-- ---------------------------------------------------------------- grants
revoke all on function public.can_view_chart(public.chart_library) from public, anon;
grant execute on function public.can_view_chart(public.chart_library) to authenticated;
revoke all on function public.authorize_media(text, uuid) from public;
grant execute on function public.authorize_media(text, uuid) to anon, authenticated, service_role;
