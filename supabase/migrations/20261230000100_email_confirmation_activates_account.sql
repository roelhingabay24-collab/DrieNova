-- Owner decision 2026-12-30: anyone may create an account. Confirming the email address activates it, so
-- the link in the email leads to the dashboard and no invitation code is needed (ADR 0014).
--
-- What this opens: everything meant for "any active account", such as videos set to "all members", checkout
-- and the member home. Memberships, bought courses and staff access still need their own grant.
-- What stays closed: an account whose email is not confirmed, and any suspended account.
-- An account inserted as already confirmed (staff setup, dashboard "Add user") is not activated here; staff
-- setups are activated by their own invitation, as before.

create function private.activate_confirmed_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set invited_at = now() where id = new.id and invited_at is null;
  return new;
end $$;
revoke all on function private.activate_confirmed_account() from public;

create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function private.activate_confirmed_account();

-- People who already confirmed their email and were left waiting for a code.
update public.profiles p set invited_at = now()
  from auth.users u
 where u.id = p.id and p.invited_at is null and u.email_confirmed_at is not null;

comment on column public.profiles.invited_at is
  'When this account was activated: its email was confirmed, or it redeemed an invitation. Null: not active.';
