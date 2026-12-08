-- DrieNova temporary-password setup for project ttjnhjytdtgvjigudwom
-- Paste this entire file into the Supabase SQL Editor and run it once.
-- The transaction applies pending migrations through 20261206001500 and refreshes the API schema.
-- If the MFA settings migration is pending, it preserves the existing MFA requirement.
-- An error rolls back every database change in this file.

begin;
lock table supabase_migrations.schema_migrations in share row exclusive mode;

do $check_history$
declare
  missing_version text;
begin
  select min(v.version) into missing_version
    from (values ('20261206000100'), ('20261206000200'), ('20261206000300'), ('20261206000400'), ('20261206000500'), ('20261206000600'), ('20261206000700'), ('20261206000800'), ('20261206000900'), ('20261206001000'), ('20261206001100')) as v(version)
    where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v.version);
  if missing_version is not null then
    raise exception 'Required DrieNova migration % is missing from history. Confirm you are in the correct project before continuing.', missing_version;
  end if;

  select min(v.version) into missing_version
    from (values ('20261206001200'), ('20261206001300'), ('20261206001400'), ('20261206001500')) as v(version)
    where v.version < (select max(version) from supabase_migrations.schema_migrations)
      and not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v.version);
  if missing_version is not null then
    raise exception 'Migration history has a gap at %. Review the applied migrations before changing the project.', missing_version;
  end if;
end
$check_history$;

-- 20261206001200_admin_mfa_switch.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261206001200') then
    execute $migration_sql$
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
$migration_sql$;
    update private.security_config set enabled = true, note = 'MFA requirement preserved during account setup update'
      where key = 'admin_mfa_required';
    insert into supabase_migrations.schema_migrations (version, name) values ('20261206001200', 'admin_mfa_switch');
  end if;
end
$apply_migration$;

-- 20261206001300_invitation_roles.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261206001300') then
    execute $migration_sql$
-- Invitations that carry a role (owner request, 2026-12-06).
--
-- The owner can invite someone as an admin; when that person signs up with the code, the admin role
-- is granted in the same sign-up transaction. Member invitations (role null) work as before.
-- Only the owner may issue admin invitations, matching owner_set_role. Owner invitations are not possible:
-- an extra owner is still granted only through owner_set_role.

alter table public.invitations
  add column role public.app_role check (role is null or role = 'admin');

-- The old three-argument version is replaced; dropping it avoids an ambiguous overload for PostgREST.
drop function public.admin_create_invitation(text, text, integer);

create function public.admin_create_invitation(
  p_email text default null, p_note text default '', p_days integer default 14, p_role text default 'member')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.invitations;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  if p_role is null or p_role not in ('member', 'admin') then raise exception 'role_invalid'; end if;
  if p_role = 'admin' and not private.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_email is not null and btrim(p_email) <> '' and lower(btrim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email_invalid';
  end if;
  v_row := private.issue_invitation(p_email, p_note, p_days);
  if p_role = 'admin' then
    update public.invitations set role = 'admin' where id = v_row.id returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'code', v_row.code, 'expires_at', v_row.expires_at, 'role', coalesce(v_row.role::text, 'member'));
end $$;

-- Sign-up: as before, plus the invitation's role (if any), recorded in the audit log.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  v_inv public.invitations;
begin
  select * into v_inv from public.invitations
   where code = v_code and used_at is null and revoked_at is null and expires_at > now()
   for update;
  if not found or (v_inv.email is not null and v_inv.email <> lower(coalesce(new.email, ''))) then
    raise exception 'invitation_required' using errcode = 'check_violation';
  end if;
  update public.invitations set used_by = new.id, used_at = now() where id = v_inv.id;

  if char_length(v_name) < 2 then
    v_name := 'Member ' || left(new.id::text, 8);
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;

  if v_inv.role is not null then
    insert into public.user_roles (user_id, role, granted_by) values (new.id, v_inv.role, v_inv.created_by)
    on conflict do nothing;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
    values (v_inv.created_by, 'grant_role', 'user_roles', new.id::text,
            jsonb_build_object('role', v_inv.role, 'invitation_id', v_inv.id), 'Granted by role invitation');
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function public.admin_create_invitation(text, text, integer, text) from public, anon;
grant execute on function public.admin_create_invitation(text, text, integer, text) to authenticated;
revoke all on function private.handle_new_user() from public;
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261206001300', 'invitation_roles');
  end if;
end
$apply_migration$;

-- 20261206001400_redact_invitation_audit_codes.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261206001400') then
    execute $migration_sql$
-- Keep invitation events and change metadata without recording a redeemable code.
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

  if tg_table_schema = 'public' and tg_table_name = 'invitations' and v_changes ? 'code' then
    v_changes := jsonb_set(v_changes, '{code}', to_jsonb('[redacted]'::text));
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'key', concat_ws(':', v_row ->> 'user_id', v_row ->> 'role', v_row ->> 'plan_id', v_row ->> 'course_id')),
          v_changes,
          nullif(current_setting('drienova.audit_reason', true), ''));
  return coalesce(new, old);
end $$;
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261206001400', 'redact_invitation_audit_codes');
  end if;
end
$apply_migration$;

-- 20261206001500_account_setup.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261206001500') then
    execute $migration_sql$
-- Staff provision an email-bound invitation. It becomes an Auth user only after password setup.

alter table public.invitations add column requires_password_setup boolean not null default false;

create table private.account_setups (
  invitation_id uuid primary key references public.invitations (id) on delete cascade,
  display_name text not null,
  password_hash bytea not null,
  activation_proof uuid not null default gen_random_uuid()
);
revoke all on private.account_setups from public, anon, authenticated, service_role;

create function public.admin_prepare_account(p_email text, p_display_name text, p_email_verified boolean, p_role text default 'member') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_display_name, ''));
  v_inv public.invitations;
  v_password text;
begin
  if not private.is_admin() or (p_role = 'admin' and not private.is_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('member', 'admin') then raise exception 'role_invalid'; end if;
  if p_email_verified is distinct from true then raise exception 'email_verification_required'; end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalid'; end if;
  if char_length(v_name) not between 2 and 40 then raise exception 'display_name_invalid'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'account_exists'; end if;
  if exists (select 1 from public.invitations where email = v_email and requires_password_setup
             and used_at is null and revoked_at is null and expires_at > now()) then
    raise exception 'account_setup_exists';
  end if;

  v_inv := private.issue_invitation(v_email, '', 3);
  update public.invitations set requires_password_setup = true,
    role = case when p_role = 'admin' then 'admin'::public.app_role end where id = v_inv.id;
  v_password := 'Aa1!' || replace(gen_random_uuid()::text, '-', '');
  insert into private.account_setups (invitation_id, display_name, password_hash)
  values (v_inv.id, v_name, sha256(convert_to(v_password, 'UTF8')));
  return jsonb_build_object('setup_id', v_inv.id, 'email', v_email, 'display_name', v_name, 'role', p_role,
    'expires_at', v_inv.expires_at, 'temporary_password', v_password);
end $$;

-- A server with a verified temporary password gets an internal proof for Auth sign-up.
create function public.verify_account_setup(p_setup_id uuid, p_temporary_password text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', i.email, 'invite_code', i.code, 'proof', s.activation_proof)
  from public.invitations i join private.account_setups s on s.invitation_id = i.id
  where i.id = p_setup_id and i.requires_password_setup
    and i.used_at is null and i.revoked_at is null and i.expires_at > now()
    and s.password_hash = sha256(convert_to(p_temporary_password, 'UTF8'))
    and not exists (select 1 from auth.users u where lower(u.email) = i.email)
  limit 1
$$;

-- Consume the proof in the Auth insert transaction. Strip it before Auth stores user metadata.
create function private.consume_account_setup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  v_proof text := new.raw_user_meta_data ->> 'account_setup_proof';
  v_inv public.invitations;
  v_name text;
begin
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'account_setup_proof';
  select * into v_inv from public.invitations where code = v_code and requires_password_setup;
  if not found then return new; end if;

  if v_inv.email is distinct from lower(new.email) or v_inv.used_at is not null
     or v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_required' using errcode = 'check_violation';
  end if;
  delete from private.account_setups where invitation_id = v_inv.id and activation_proof::text = v_proof
    returning display_name into v_name;
  if not found then raise exception 'invitation_required' using errcode = 'check_violation'; end if;
  new.raw_user_meta_data := jsonb_set(new.raw_user_meta_data, '{display_name}', to_jsonb(v_name));
  return new;
end $$;

create trigger consume_account_setup before insert on auth.users
  for each row execute function private.consume_account_setup();

create or replace function public.check_invitation(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.invitations
    where code = upper(btrim(coalesce(p_code, ''))) and not requires_password_setup
      and used_at is null and revoked_at is null and expires_at > now())
$$;

revoke all on function public.admin_prepare_account(text, text, boolean, text) from public, anon;
grant execute on function public.admin_prepare_account(text, text, boolean, text) to authenticated;
revoke all on function public.verify_account_setup(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_account_setup(uuid, text) to service_role;
revoke all on function private.consume_account_setup() from public;
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261206001500', 'account_setup');
  end if;
end
$apply_migration$;

do $verify_setup$
begin
  if to_regprocedure('public.admin_prepare_account(text,text,boolean,text)') is null
     or to_regprocedure('public.verify_account_setup(uuid,text)') is null then
    raise exception 'Migration history and account-setup functions disagree. Inspect the current schema before retrying.';
  end if;
end
$verify_setup$;

notify pgrst, 'reload schema';
commit;

select to_regprocedure('public.admin_prepare_account(text,text,boolean,text)') as setup_function;
