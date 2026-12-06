-- Admin-led community (owner requirement, 2026-12-06).
--
-- Only admins (MFA session) create, publish, edit, pin and delete posts. Members read published
-- posts, comment, reply one level deep, edit or delete their own comments and report comments.
-- Enforced here with RLS, column grants and triggers; the UI only mirrors it.
--
-- Feed order: pinned posts first (most recently pinned on top), then published_at descending.
-- Comments never change the order: nothing in this migration touches a post when a comment is added.

-- ---------------------------------------------------------------- posts
alter table public.community_posts
  add column title            text not null default '' check (char_length(title) <= 160),
  add column kind             text not null default 'discussion' check (kind in ('discussion', 'announcement', 'education')),
  add column media            jsonb not null default '[]'::jsonb
    check (jsonb_typeof(media) = 'array' and jsonb_array_length(media) <= 6),
  add column comments_enabled boolean not null default true,
  add column published_at     timestamptz,
  add column pinned_at        timestamptz,
  add column edited_at        timestamptz;

-- Posts written before this change stay visible as published.
update public.community_posts set published_at = created_at where published_at is null;

drop index if exists public.community_posts_created_idx;
create index community_posts_feed_idx on public.community_posts (pinned_at desc nulls last, published_at desc);

-- Each media item: {"type": "image" | "video", "path": "posts/<file>", "alt": "..."} in the community-media bucket.
create or replace function private.guard_community_post_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
begin
  for v_item in select * from jsonb_array_elements(new.media) loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'type', '') not in ('image', 'video')
       or coalesce(v_item ->> 'path', '') !~ '^posts/[A-Za-z0-9._/-]{1,200}$'
       or char_length(coalesce(v_item ->> 'alt', '')) > 300 then
      raise exception 'media_invalid';
    end if;
  end loop;
  if tg_op = 'UPDATE' and (new.title, new.body, new.media) is distinct from (old.title, old.body, old.media) then
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger guard_community_post_admin before insert or update on public.community_posts
  for each row execute function private.guard_community_post_admin();

-- Posts are now staff content: audit every change.
create trigger audit_row after insert or update or delete on public.community_posts
  for each row execute function private.audit_row();

revoke insert, update on public.community_posts from authenticated;
grant insert (author_id, title, body, kind, media, comments_enabled, published_at, pinned_at) on public.community_posts to authenticated;
grant update (title, body, kind, media, comments_enabled, published_at, pinned_at, moderation_status) on public.community_posts to authenticated;

drop policy posts_read on public.community_posts;
drop policy posts_insert on public.community_posts;
drop policy posts_update on public.community_posts;
drop policy posts_delete_own on public.community_posts;

create policy posts_read on public.community_posts for select to authenticated
  using (private.is_admin()
         or (moderation_status = 'visible' and published_at is not null and published_at <= now()
             and private.can_use_community(auth.uid())));
create policy posts_admin_insert on public.community_posts for insert to authenticated
  with check (private.is_admin() and author_id = auth.uid());
create policy posts_admin_update on public.community_posts for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy posts_admin_delete on public.community_posts for delete to authenticated
  using (private.is_admin());

-- ---------------------------------------------------------------- comments and replies
alter table public.comments
  add column parent_id uuid references public.comments (id) on delete cascade,
  add column edited_at timestamptz;
create index comments_parent_idx on public.comments (parent_id);

-- Replies go one level deep and stay on the same post; edits are stamped.
create or replace function private.guard_comment_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.parent_id is not null then
    if not exists (select 1 from public.comments c
                    where c.id = new.parent_id and c.post_id = new.post_id and c.parent_id is null) then
      raise exception 'reply_parent_invalid';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger guard_comment_thread before insert or update on public.comments
  for each row execute function private.guard_comment_thread();

grant insert (parent_id) on public.comments to authenticated;

-- Readable and writable only on posts the member can see; new comments only where the admin allows them.
drop policy comments_read on public.comments;
drop policy comments_insert on public.comments;
create policy comments_read on public.comments for select to authenticated
  using (private.is_admin()
         or author_id = auth.uid()
         or (moderation_status = 'visible' and private.can_use_community(auth.uid()) and not private.is_blocked_by_me(author_id)
             and exists (select 1 from public.community_posts p
                          where p.id = post_id and p.moderation_status = 'visible'
                            and p.published_at is not null and p.published_at <= now())));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = auth.uid()
              and (private.is_admin()
                   or (private.can_use_community(auth.uid())
                       and exists (select 1 from public.community_posts p
                                    where p.id = post_id and p.moderation_status = 'visible' and p.comments_enabled
                                      and p.published_at is not null and p.published_at <= now()))));

-- Comment moderation is recorded by admin_moderate (audit_logs with reason). Deletions are audited too.
create trigger audit_comment_delete after delete on public.comments
  for each row execute function private.audit_row();

-- Members report comments only; posts are staff content.
drop policy reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and private.is_active_user(auth.uid())
              and (target_type in ('comment', 'user') or private.is_admin()));

-- Which accounts are staff, so comments by the mentor can be labelled. Only for community readers.
create or replace function public.community_staff_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when private.is_admin() or private.can_use_community(auth.uid())
              then coalesce(array_agg(distinct user_id), '{}') else '{}' end
    from public.user_roles where role in ('admin', 'owner')
$$;
revoke all on function public.community_staff_ids() from public, anon;
grant execute on function public.community_staff_ids() to authenticated;

-- ---------------------------------------------------------------- media
-- Community images and videos. Readable by anyone who may read the community (the bucket is
-- private, so the client asks for a short-lived signed URL); only admins upload or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('community-media', 'community-media', false, 104857600,
   array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;

create policy "admins manage community media" on storage.objects for all to authenticated
  using (bucket_id = 'community-media' and private.is_admin())
  with check (bucket_id = 'community-media' and private.is_admin());
create policy "community can read community media" on storage.objects for select to authenticated
  using (bucket_id = 'community-media' and private.can_use_community(auth.uid()));

revoke all on all functions in schema private from public;
grant execute on function private.payment_code(uuid) to authenticated;
grant execute on function
  private.trade_is_visible(timestamptz, timestamptz), private.can_view_trades(uuid), private.can_use_community(uuid),
  private.is_blocked_by_me(uuid)
  to anon, authenticated;
