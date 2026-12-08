-- DrieNova pre-release admin MFA switch. Run in the linked project's SQL Editor.
-- Installs only migration 20261206001200 and records it for later CLI deploys.
begin;

create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text
);

do $guard$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261206001200') then
    raise exception 'Migration 20261206001200 is already recorded. Check public.admin_mfa_required() before making any changes.';
  end if;
end;
$guard$;

-- Switch for the admin two-step verification (MFA) requirement (owner decision, 2026-12-06).
--
-- TEMPORARY, PRE-RELEASE ONLY. The owner turned the requirement off while the platform is not yet released.
-- While it is off, an admin or owner role counts with a password-only (aal1) session.
--
-- TURN IT BACK ON BEFORE RELEASE. In Dashboard -> SQL Editor run:
--   update private.security_config set enabled = true where key = 'admin_mfa_required';
-- The web app reads the same switch through public.admin_mfa_required(), so no code change or redeploy is needed.
--
-- A missing row counts as "required": the check fails closed.

create table private.security_config (
  key        text primary key,
  enabled    boolean not null,
  note       text not null default '',
  updated_at timestamptz not null default now()
);
revoke all on private.security_config from public, anon, authenticated;

insert into private.security_config (key, enabled, note)
values ('admin_mfa_required', false, 'Off before release by owner decision (2026-12-06). Turn on before real members join.');

create or replace function private.admin_mfa_required() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from private.security_config where key = 'admin_mfa_required'), true)
$$;

-- Same checks as before, except that aal2 is needed only while the switch is on.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select (not private.admin_mfa_required() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
     and private.is_active_user(auth.uid())
     and exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin', 'owner'))
$$;

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select (not private.admin_mfa_required() or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
     and private.is_active_user(auth.uid())
     and exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'owner')
$$;

-- For the web app's admin route guard only; the database enforces the rule through is_admin()/is_owner().
create or replace function public.admin_mfa_required() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.admin_mfa_required()
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public.admin_mfa_required() from public, anon;
grant execute on function public.admin_mfa_required() to authenticated;
revoke all on function private.admin_mfa_required() from public;
grant execute on function private.admin_mfa_required() to authenticated;

insert into supabase_migrations.schema_migrations (version, name)
values ('20261206001200', 'admin_mfa_switch');

notify pgrst, 'reload schema';
commit;

select public.admin_mfa_required() as admin_mfa_required;
