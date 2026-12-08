-- DrieNova username account setup for project ttjnhjytdtgvjigudwom
-- Run this entire file in the Supabase SQL Editor before deploying the web change.
-- Applies pending DrieNova migrations through 20261208002000 in one transaction.

begin;
lock table supabase_migrations.schema_migrations in share row exclusive mode;

do $check_history$
declare
  missing_version text;
begin
  select min(v.version) into missing_version from (values ('20261206000100'), ('20261206000200'), ('20261206000300'), ('20261206000400'), ('20261206000500'), ('20261206000600'), ('20261206000700'), ('20261206000800'), ('20261206000900'), ('20261206001000'), ('20261206001100'), ('20261206001200'), ('20261206001300'), ('20261206001400'), ('20261206001500')) as v(version)
    where not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v.version);
  if missing_version is not null then
    raise exception 'Required DrieNova migration % is missing from history.', missing_version;
  end if;
  select min(v.version) into missing_version from (values ('20261207001600'), ('20261207001700'), ('20261207001800'), ('20261208001900'), ('20261208002000')) as v(version)
    where v.version < (select max(version) from supabase_migrations.schema_migrations)
      and not exists (select 1 from supabase_migrations.schema_migrations m where m.version = v.version);
  if missing_version is not null then
    raise exception 'Migration history has a gap at %. Review the applied migrations before retrying.', missing_version;
  end if;
end
$check_history$;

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

do $verify_setup$
begin
  if to_regprocedure('public.admin_replace_account_setup(uuid)') is null
     or to_regprocedure('public.admin_prepare_username_account(text)') is null
     or to_regprocedure('public.verify_signin_setup(text,text)') is null then
    raise exception 'Account setup functions and migration history disagree.';
  end if;
end
$verify_setup$;

notify pgrst, 'reload schema';
commit;

select version, name from supabase_migrations.schema_migrations where version = '20261208002000';
