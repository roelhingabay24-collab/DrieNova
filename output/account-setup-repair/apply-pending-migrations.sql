-- DrieNova idempotent catch-up migration script (through 20261208002100)
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> New query and click Run.
-- Safely skips any migration already recorded in supabase_migrations.schema_migrations,
-- applies pending migrations in order (including username account setup 002000 and outcome charts 002100),
-- and refreshes the PostgREST API schema cache.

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
    raise exception 'Required DrieNova migration % is missing. Confirm you are in the correct Supabase project.', missing_version;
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
    update private.security_config set enabled = true, note = 'MFA requirement preserved during catch-up update' where key = 'admin_mfa_required';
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

-- 20261207001600_staff_operations.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261207001600') then
    execute $migration_sql$
-- Staff work queue and changes that must commit together.
create function public.admin_work_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  return jsonb_build_object(
    'reviews', (select count(*) from public.payment_submissions where status = 'submitted'),
    'requests', (select count(*) from public.invitation_requests where status = 'pending'),
    'expiring_setups', (select count(*) from public.invitations where requires_password_setup
      and used_at is null and revoked_at is null and expires_at > now() and expires_at <= now() + interval '24 hours'),
    'reports', (select count(*) from public.reports where status = 'open'),
    'pending_orders', (select count(*) from public.orders where status = 'pending' and provider = 'manual'),
    'courses', (select count(*) from public.courses where status = 'published'),
    'trades', (select count(*) from public.trade_posts where published_at <= now() and expires_at > now())
  ) || (select jsonb_build_object('revenue', coalesce(sum(gross_minor), 0), 'orders', coalesce(sum(paid_orders), 0))
    from public.admin_revenue_summary(now() - interval '30 days', now()));
end $$;

create function public.admin_record_manual_refund(p_order_id uuid, p_reference text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_reference text := btrim(coalesce(p_reference, ''));
  v_event text := 'refund:' || p_order_id;
begin
  perform private.require_admin(p_reason);
  if char_length(v_reference) not between 3 and 120 then raise exception 'refund_reference_invalid'; end if;
  if char_length(p_reason) > 500 then raise exception 'remarks_too_long'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.provider <> 'manual' then raise exception 'not_bank_transfer'; end if;
  if v_order.status = 'refunded' and exists (select 1 from public.payment_events
      where provider = 'manual' and provider_event_id = v_event and metadata ->> 'reference' = v_reference) then
    return 'already_recorded';
  end if;
  if v_order.status <> 'paid' then raise exception 'refund_order_not_paid'; end if;

  update public.orders set status = 'refunded' where id = v_order.id;
  perform private.revoke_order(v_order.id, 'refunded');
  insert into public.payment_events (provider, provider_event_id, event_type, order_id, amount_minor, currency, livemode, outcome, metadata)
  values ('manual', v_event, 'manual.refunded', v_order.id, v_order.total_minor, v_order.currency, true, 'refunded',
    jsonb_build_object('reference', v_reference, 'recorded_by', auth.uid()));
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
  values (auth.uid(), 'refund', 'orders', v_order.id::text,
    jsonb_build_object('amount_minor', v_order.total_minor, 'reference', v_reference), btrim(p_reason));
  insert into public.notifications (user_id, type, payload)
  values (v_order.user_id, 'payment_refunded', jsonb_build_object('order_id', v_order.id));
  return 'recorded';
end $$;

create function public.admin_record_trade_outcome(p_trade_id uuid, p_outcome public.trade_outcome, p_notes text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_trade public.trade_posts;
  v_notes text := btrim(coalesce(p_notes, ''));
  v_update uuid;
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_outcome is null or char_length(v_notes) not between 1 and 2000 then raise exception 'invalid_trade_outcome'; end if;
  select * into v_trade from public.trade_posts where id = p_trade_id for update;
  if not found then raise exception 'trade_not_found'; end if;

  if v_trade.status = 'closed' then
    select id into v_update from public.trade_updates where trade_id = p_trade_id and kind = 'outcome'
      and outcome = p_outcome and notes = v_notes order by created_at, id limit 1;
    if found then return v_update; end if;
  end if;
  if v_trade.status <> 'open' then raise exception 'trade_outcome_requires_open_trade'; end if;

  insert into public.trade_updates (trade_id, kind, outcome, notes, author_id)
  values (p_trade_id, 'outcome', p_outcome, v_notes, auth.uid()) returning id into v_update;
  update public.trade_posts set status = 'closed' where id = p_trade_id;
  return v_update;
end $$;

create function public.admin_promotion_usage(p_ids uuid[]) returns table (promotion_id uuid, used bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if cardinality(p_ids) > 50 then raise exception 'too_many_promotions'; end if;
  return query select r.promotion_id, count(*) from public.promotion_redemptions r
    where r.state = 'committed' and r.promotion_id = any(p_ids) group by r.promotion_id;
end $$;

revoke all on function public.admin_work_queue() from public, anon;
grant execute on function public.admin_work_queue() to authenticated;
revoke all on function public.admin_record_manual_refund(uuid, text, text) from public, anon;
grant execute on function public.admin_record_manual_refund(uuid, text, text) to authenticated;
revoke all on function public.admin_record_trade_outcome(uuid, public.trade_outcome, text) from public, anon;
grant execute on function public.admin_record_trade_outcome(uuid, public.trade_outcome, text) to authenticated;
revoke all on function public.admin_promotion_usage(uuid[]) from public, anon;
grant execute on function public.admin_promotion_usage(uuid[]) to authenticated;
-- Replace an expired or revoked credential with a fresh setup for the same person.
create function public.admin_replace_account_setup(p_setup_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.invitations;
  v_name text;
  v_replacement jsonb;
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select display_name into v_name from private.account_setups where invitation_id = p_setup_id for update;
  if not found then raise exception 'setup_not_replaceable'; end if;
  select * into v_old from public.invitations where id = p_setup_id for update;
  if not found or not v_old.requires_password_setup or v_old.used_at is not null
    or (v_old.revoked_at is null and v_old.expires_at > now()) then raise exception 'setup_not_replaceable'; end if;
  v_replacement := public.admin_prepare_account(v_old.email, v_name, true,
    case when v_old.role = 'admin' then 'admin' else 'member' end);
  delete from private.account_setups where invitation_id = p_setup_id;
  update public.invitations set note = 'Setup replaced', revoked_at = coalesce(revoked_at, now()) where id = p_setup_id;
  return v_replacement;
end $$;

revoke all on function public.admin_replace_account_setup(uuid) from public, anon;
grant execute on function public.admin_replace_account_setup(uuid) to authenticated;

-- Apply a complete selection in one transaction. Existing memberships read these benefits live.
create function public.admin_set_plan_courses(p_plan_id uuid, p_course_ids uuid[], p_expected uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_current uuid[];
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_course_ids is null or p_expected is null or cardinality(p_course_ids) > 200
    or array_position(p_course_ids, null) is not null then raise exception 'plan_courses_invalid'; end if;
  perform 1 from public.plans where id = p_plan_id for update;
  if not found then raise exception 'plan_not_found'; end if;
  select coalesce(array_agg(course_id order by course_id), '{}'::uuid[]) into v_current
    from public.plan_courses where plan_id = p_plan_id;
  if v_current is distinct from array(select distinct id from unnest(p_expected) as ids(id) order by id) then
    raise exception 'plan_courses_changed';
  end if;
  delete from public.plan_courses where plan_id = p_plan_id and course_id <> all (p_course_ids);
  insert into public.plan_courses (plan_id, course_id)
    select p_plan_id, id from unnest(p_course_ids) as ids(id) on conflict do nothing;
end $$;

revoke all on function public.admin_set_plan_courses(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.admin_set_plan_courses(uuid, uuid[], uuid[]) to authenticated;

-- A retired plan stays visible in its members' history and benefit summaries.
create policy plans_membership_read on public.plans for select to authenticated
  using (exists (select 1 from public.memberships m where m.plan_id = plans.id and m.user_id = auth.uid()));
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261207001600', 'staff_operations');
  end if;
end
$apply_migration$;

-- 20261207001700_member_notifications.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261207001700') then
    execute $migration_sql$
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
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261207001700', 'member_notifications');
  end if;
end
$apply_migration$;

-- 20261207001800_lesson_practice.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261207001800') then
    execute $migration_sql$
create table public.lesson_practice (
  lesson_id uuid primary key references public.lessons(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 400),
  option_a text not null check (char_length(btrim(option_a)) between 1 and 200),
  option_b text not null check (char_length(btrim(option_b)) between 1 and 200),
  option_c text not null check (char_length(btrim(option_c)) between 1 and 200),
  correct_option text not null check (correct_option in ('option_a', 'option_b', 'option_c')),
  explanation text not null check (char_length(btrim(explanation)) between 1 and 600)
);
alter table public.lesson_practice enable row level security;
revoke all on public.lesson_practice from public, anon, authenticated;
grant select on public.lesson_practice to anon, authenticated;
grant insert, update, delete on public.lesson_practice to authenticated;
create policy lesson_practice_access on public.lesson_practice for select to anon, authenticated
  using (private.can_access_lesson(auth.uid(), lesson_id));
create policy lesson_practice_staff on public.lesson_practice for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
create trigger audit_lesson_practice after insert or update or delete on public.lesson_practice
  for each row execute function private.audit_row();
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261207001800', 'lesson_practice');
  end if;
end
$apply_migration$;

-- 20261208001900_reset_pending_account_setup.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261208001900') then
    execute $migration_sql$
-- Replace an unactivated setup, including one whose temporary password is still valid.
create or replace function public.admin_replace_account_setup(p_setup_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.invitations;
  v_name text;
  v_replacement jsonb;
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select display_name into v_name from private.account_setups where invitation_id = p_setup_id for update;
  if not found then raise exception 'setup_not_replaceable'; end if;
  select * into v_old from public.invitations where id = p_setup_id for update;
  if not found or not v_old.requires_password_setup or v_old.used_at is not null then
    raise exception 'setup_not_replaceable';
  end if;

  -- Revoke before issuing the replacement so there is only one open setup for this email.
  -- A failure to issue the replacement rolls the revocation back.
  update public.invitations set note = 'Setup replaced', revoked_at = coalesce(revoked_at, now()) where id = p_setup_id;
  v_replacement := public.admin_prepare_account(v_old.email, v_name, true,
    case when v_old.role = 'admin' then 'admin' else 'member' end);
  delete from private.account_setups where invitation_id = p_setup_id;
  return v_replacement;
end $$;

revoke all on function public.admin_replace_account_setup(uuid) from public, anon;
grant execute on function public.admin_replace_account_setup(uuid) to authenticated;
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261208001900', 'reset_pending_account_setup');
  end if;
end
$apply_migration$;

-- 20261208002000_username_account_setup.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261208002000') then
    execute $migration_sql$
-- A staff member can prepare a member username using the existing one-time account setup.
create function public.admin_prepare_username_account(p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_username !~ '^[a-z0-9][a-z0-9_-]{2,31}$' then raise exception 'username_invalid'; end if;
  return public.admin_prepare_account(v_username || '@accounts.drienova.invalid', v_username, true, 'member');
end $$;

-- Only the activation function needs to identify a setup by its sign-in address.
create function public.verify_signin_setup(p_login_email text, p_temporary_password text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.verify_account_setup(i.id, p_temporary_password)
  from public.invitations i
  where i.email = lower(btrim(p_login_email)) and i.requires_password_setup
    and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  order by i.created_at desc, i.id desc
  limit 1
$$;

-- Keep the internal sign-in addresses reserved for prepared member accounts.
-- On insert, this runs before consume_account_setup removes the one-time proof.
create function private.check_username_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if lower(old.email) is distinct from lower(new.email) and (
      lower(old.email) like '%@accounts.drienova.invalid' or lower(new.email) like '%@accounts.drienova.invalid'
    ) then raise exception 'username_address_reserved' using errcode = 'check_violation'; end if;
    return new;
  end if;

  if lower(new.email) like '%@accounts.drienova.invalid' and not exists (
    select 1 from public.invitations i join private.account_setups s on s.invitation_id = i.id
    where i.email = lower(new.email) and i.code = new.raw_user_meta_data ->> 'invite_code'
      and i.requires_password_setup and i.role is null
      and s.activation_proof::text = new.raw_user_meta_data ->> 'account_setup_proof'
  ) then raise exception 'username_address_reserved' using errcode = 'check_violation'; end if;
  return new;
end $$;

create trigger check_username_account before insert or update of email on auth.users
  for each row execute function private.check_username_account();

revoke all on function public.admin_prepare_username_account(text) from public, anon;
grant execute on function public.admin_prepare_username_account(text) to authenticated;
revoke all on function public.verify_signin_setup(text, text) from public, anon, authenticated;
grant execute on function public.verify_signin_setup(text, text) to service_role;
revoke all on function private.check_username_account() from public;
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261208002000', 'username_account_setup');
  end if;
end
$apply_migration$;

-- 20261208002100_trade_update_charts.sql
do $apply_migration$
begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '20261208002100') then
    execute $migration_sql$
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
$migration_sql$;
    insert into supabase_migrations.schema_migrations (version, name) values ('20261208002100', 'trade_update_charts');
  end if;
end
$apply_migration$;

do $verify_all$
begin
  if to_regprocedure('public.admin_prepare_username_account(text)') is null
     or to_regprocedure('public.verify_signin_setup(text,text)') is null
     or to_regprocedure('public.admin_replace_account_setup(uuid)') is null
     or to_regprocedure('public.admin_record_trade_outcome(uuid,public.trade_outcome,text,text)') is null then
    raise exception 'Expected DrieNova RPC functions are missing after catch-up. Inspect schema_migrations before retrying.';
  end if;
end
$verify_all$;

notify pgrst, 'reload schema';
commit;

select to_regprocedure('public.admin_prepare_username_account(text)') as username_setup_rpc,
       to_regprocedure('public.admin_record_trade_outcome(uuid,public.trade_outcome,text,text)') as trade_outcome_rpc,
       (select max(version) from supabase_migrations.schema_migrations) as latest_migration;
