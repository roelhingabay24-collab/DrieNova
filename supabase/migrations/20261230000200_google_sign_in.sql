-- Owner decision 2026-12-30: people sign in with Google only (ADR 0015). Google has already checked the address,
-- so Auth confirms it at the first sign-in, and that activates the account (trigger in 20261230000100).
--
-- From now on only an account that Google vouches for activates itself. An email and password account made
-- through the API stays inactive even if the email provider is switched on by mistake. Accounts that are
-- already active are not touched, and neither are roles, memberships, purchases or invitations.

create or replace function private.activate_confirmed_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- raw_app_meta_data and auth.identities are written by Auth only; the user cannot change either.
  if new.raw_app_meta_data ->> 'provider' = 'google'
     or exists (select 1 from auth.identities where user_id = new.id and provider = 'google') then
    update public.profiles set invited_at = now() where id = new.id and invited_at is null;
  end if;
  return new;
end $$;
revoke all on function private.activate_confirmed_account() from public;

-- A new profile takes the name from Google. Only the first line changes; the rest is 20261219002500's version.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(left(btrim(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), new.raw_user_meta_data ->> 'full_name', '')), 40));
  v_code text := btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', ''));
begin
  if char_length(v_name) < 2 then
    v_name := 'Member ' || left(new.id::text, 8);
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;
  if v_code <> '' then
    perform private.redeem_invitation_for(new.id, new.email, v_code, false);
  end if;
  return new;
end $$;
revoke all on function private.handle_new_user() from public;

comment on column public.profiles.invited_at is
  'When this account was activated: its first Google sign-in, or it redeemed an invitation. Null: not active.';
