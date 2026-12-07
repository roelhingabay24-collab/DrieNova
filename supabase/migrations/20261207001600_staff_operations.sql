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
