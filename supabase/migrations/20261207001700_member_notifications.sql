create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  payments boolean not null default false,
  membership boolean not null default false,
  replies boolean not null default false
);
alter table public.notification_preferences enable row level security;
create policy notification_preferences_own on public.notification_preferences to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notification_preferences from public, anon, authenticated;
grant select, insert on public.notification_preferences to authenticated;
grant update (payments, membership, replies) on public.notification_preferences to authenticated;

create function private.notify_comment_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and new.moderation_status = 'visible' then
    insert into public.notifications (user_id, type, payload)
      select parent.author_id, 'comment_reply', jsonb_build_object('post_id', new.post_id, 'comment_id', new.id)
      from public.comments parent
      join public.notification_preferences prefs on prefs.user_id = parent.author_id and prefs.replies
      where parent.id = new.parent_id and parent.author_id <> new.author_id and parent.moderation_status = 'visible';
  end if;
  return new;
end $$;
revoke all on function private.notify_comment_reply() from public;
create trigger notify_comment_reply after insert on public.comments
  for each row execute function private.notify_comment_reply();
