-- Owner decision 2026-12-19: DrieNova is recorded video tutorials only. The trading journal and the
-- member community are switched off for members here in the database, not only hidden in the app.
--
-- * Members: journal entries, journal updates and charts, community posts, other members' comments,
--   reactions and community media are refused, whatever their plan includes.
-- * Staff keep full access through private.is_admin() (staff role with aal2), so /admin keeps working.
-- * Nothing is deleted. A member still sees their own past comments (author_id = auth.uid()).
-- * To switch either feature back on, an admin sets it to On in Admin > Settings (audited, MFA).

insert into public.settings (key, value, description) values
  ('journal_for_members', 'false',
   'When on, members whose plan includes the journal can read journal entries. Off since 2026-12-19: video tutorials only.'),
  ('community_for_members', 'false',
   'When on, members can read the community and comment. Off since 2026-12-19: video tutorials only.')
on conflict (key) do nothing;

alter table public.settings add constraint settings_member_switch_boolean
  check (key not in ('journal_for_members', 'community_for_members') or jsonb_typeof(value) = 'boolean');

-- Same signatures as before, so existing grants and every policy that calls them carry over.
create or replace function private.can_view_trades(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.setting_bool('journal_for_members', false)
     and private.has_active_membership(p_uid, 'trades')
$$;

create or replace function private.can_use_community(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.setting_bool('community_for_members', false)
     and private.is_active_user(p_uid)
     and (not private.setting_bool('community_requires_membership', false)
          or private.has_active_membership(p_uid, 'community'))
$$;
