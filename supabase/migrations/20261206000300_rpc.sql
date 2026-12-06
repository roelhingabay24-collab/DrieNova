-- Server-side operations. All SECURITY DEFINER with search_path = '' and explicit EXECUTE grants.
-- Payment functions are callable only by service_role (edge functions). Admin functions check
-- private.is_admin()/is_owner() (role + MFA) internally and record an audit reason.

-- ---------------------------------------------------------------- pricing
create or replace function private.discount_for(p_promo public.promotions, p_subtotal integer) returns integer
language sql immutable set search_path = '' as $$
  select case
    when p_promo.id is null then 0
    when p_promo.discount_type = 'percent' then least(p_subtotal, (p_subtotal::bigint * p_promo.discount_value / 100)::integer)
    else least(p_subtotal, p_promo.discount_value)
  end
$$;

create or replace function private.promotion_applies(p_promo public.promotions, p_kind public.product_kind, p_product_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_promo.enabled
     and (p_promo.starts_at is null or p_promo.starts_at <= now())
     and (p_promo.ends_at is null or p_promo.ends_at > now())
     and (p_promo.scope = 'all'
          or (p_promo.scope = 'course' and p_kind = 'course' and p_promo.scope_product_id = p_product_id)
          or (p_promo.scope = 'plan'   and p_kind = 'plan'   and p_promo.scope_product_id = p_product_id))
$$;

create or replace function private.promotion_in_use(p_promo_id uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from public.promotion_redemptions
   where promotion_id = p_promo_id
     and (state = 'committed' or (state = 'reserved' and reserved_until > now()))
$$;

-- ---------------------------------------------------------------- checkout (service_role only)
-- Creates a pending order with a trusted price snapshot and, if a promotion applies, an atomic
-- reservation against its redemption cap. Raises with a stable message code on rejection.
create or replace function public.create_checkout_order(
  p_user_id uuid, p_kind public.product_kind, p_product_id uuid, p_promo_code text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_title     text;
  v_price     integer;
  v_duration  integer;
  v_promo     public.promotions;
  v_code      text := nullif(upper(btrim(coalesce(p_promo_code, ''))), '');
  v_discount  integer := 0;
  v_total     integer;
  v_ttl       integer := private.setting_int('checkout_order_ttl_minutes', 60);
  v_min       integer := private.setting_int('checkout_min_total_minor', 2000);
  v_order_id  uuid;
  v_candidate public.promotions;
begin
  if not private.is_active_user(p_user_id) then
    raise exception 'account_inactive';
  end if;

  if p_kind = 'course' then
    select title, price_minor into v_title, v_price from public.courses
     where id = p_product_id and status = 'published';
    if not found then raise exception 'product_unavailable'; end if;
    if exists (select 1 from public.entitlements e
                where e.user_id = p_user_id and e.course_id = p_product_id and e.revoked_at is null
                  and (e.ends_at is null or e.ends_at > now())) then
      raise exception 'already_owned';
    end if;
  else
    select name, price_minor, duration_days into v_title, v_price, v_duration from public.plans
     where id = p_product_id and enabled;
    if not found then raise exception 'product_unavailable'; end if;
  end if;

  -- One promotion at most (no stacking). A code wins; otherwise the best automatic promotion applies.
  if v_code is not null then
    select * into v_promo from public.promotions where code = v_code for update;
    if not found or not private.promotion_applies(v_promo, p_kind, p_product_id) then
      raise exception 'promo_invalid';
    end if;
  else
    for v_candidate in
      select * from public.promotions where code is null and enabled order by id
    loop
      if private.promotion_applies(v_candidate, p_kind, p_product_id)
         and private.discount_for(v_candidate, v_price) > v_discount then
        v_promo := v_candidate;
        v_discount := private.discount_for(v_candidate, v_price);
      end if;
    end loop;
    if v_promo.id is not null then
      perform 1 from public.promotions where id = v_promo.id for update;
    end if;
  end if;

  if v_promo.id is not null then
    if v_promo.max_redemptions is not null and private.promotion_in_use(v_promo.id) >= v_promo.max_redemptions then
      if v_code is not null then raise exception 'promo_exhausted'; end if;
      v_promo := null;
    elsif exists (select 1 from public.promotion_redemptions
                   where promotion_id = v_promo.id and user_id = p_user_id and state = 'committed') then
      if v_code is not null then raise exception 'promo_already_used'; end if;
      v_promo := null;
    end if;
  end if;

  v_discount := private.discount_for(v_promo, v_price);
  v_total := v_price - v_discount;
  if v_total < v_min then
    raise exception 'total_below_minimum';
  end if;

  -- A newer checkout for the same product supersedes older pending ones (their reservations are released).
  update public.promotion_redemptions r set state = 'released'
    from public.orders o join public.order_items i on i.order_id = o.id
   where r.order_id = o.id and r.state = 'reserved'
     and o.user_id = p_user_id and o.status = 'pending' and i.product_id = p_product_id;
  update public.orders o set status = 'cancelled'
   where o.user_id = p_user_id and o.status = 'pending'
     and exists (select 1 from public.order_items i where i.order_id = o.id and i.product_id = p_product_id);

  insert into public.orders (user_id, subtotal_minor, discount_minor, total_minor, promotion_id, expires_at)
  values (p_user_id, v_price, v_discount, v_total, v_promo.id, now() + make_interval(mins => v_ttl))
  returning id into v_order_id;

  insert into public.order_items (order_id, product_kind, product_id, title_snapshot, unit_price_minor, duration_days)
  values (v_order_id, p_kind, p_product_id, v_title, v_price, v_duration);

  if v_promo.id is not null then
    insert into public.promotion_redemptions (promotion_id, order_id, user_id, reserved_until)
    values (v_promo.id, v_order_id, p_user_id, now() + make_interval(mins => v_ttl));
  end if;

  return jsonb_build_object(
    'order_id', v_order_id, 'title', v_title, 'subtotal_minor', v_price,
    'discount_minor', v_discount, 'total_minor', v_total, 'currency', 'PHP',
    'promotion_label', v_promo.label);
end $$;

create or replace function public.attach_checkout_session(p_order_id uuid, p_checkout_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set provider_checkout_id = p_checkout_id
   where id = p_order_id and status = 'pending' and provider_checkout_id is null;
  if not found then raise exception 'order_not_attachable'; end if;
end $$;

-- ---------------------------------------------------------------- grants on payment
create or replace function private.grant_order(p_order public.orders) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_item public.order_items;
  v_start timestamptz;
begin
  for v_item in select * from public.order_items where order_id = p_order.id loop
    if v_item.product_kind = 'course' then
      insert into public.entitlements (user_id, course_id, source_order_id)
      values (p_order.user_id, v_item.product_id, p_order.id)
      on conflict (source_order_id, course_id) where source_order_id is not null do nothing;
    else
      -- Renewal: a new period starts when the user's current period for this plan ends (no lost days).
      select greatest(now(), coalesce(max(ends_at), now())) into v_start
        from public.memberships
       where user_id = p_order.user_id and plan_id = v_item.product_id and revoked_at is null;
      insert into public.memberships (user_id, plan_id, starts_at, ends_at, order_id)
      values (p_order.user_id, v_item.product_id, v_start,
              v_start + make_interval(days => coalesce(v_item.duration_days, 30)), p_order.id)
      on conflict (order_id) do nothing;
    end if;
  end loop;

  update public.promotion_redemptions set state = 'committed' where order_id = p_order.id;
  insert into public.notifications (user_id, type, payload)
  values (p_order.user_id, 'order_paid', jsonb_build_object('order_id', p_order.id));
end $$;

create or replace function private.revoke_order(p_order_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.entitlements set revoked_at = now(), revoke_reason = p_reason
   where source_order_id = p_order_id and revoked_at is null;
  update public.memberships set revoked_at = now(), revoke_reason = p_reason
   where order_id = p_order_id and revoked_at is null;
  update public.promotion_redemptions set state = 'released' where order_id = p_order_id;
end $$;

-- Idempotent, order-independent processing of a verified provider event.
-- p_status is normalised by the webhook: paid | failed | refunded | disputed | ignored
create or replace function public.apply_payment_event(
  p_provider_event_id text, p_event_type text, p_status text,
  p_order_ref text, p_checkout_id text, p_payment_id text,
  p_amount_minor integer, p_currency text, p_livemode boolean, p_metadata jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_event_id uuid;
  v_order    public.orders;
  v_outcome  text;
begin
  insert into public.payment_events (provider_event_id, event_type, amount_minor, currency, livemode, outcome, metadata)
  values (p_provider_event_id, p_event_type, p_amount_minor, upper(p_currency), coalesce(p_livemode, false), 'processing',
          coalesce(p_metadata, '{}'::jsonb))
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_id;
  if v_event_id is null then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  if p_order_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_order from public.orders where id = p_order_ref::uuid for update;
  end if;
  if v_order.id is null and p_checkout_id is not null then
    select * into v_order from public.orders where provider_checkout_id = p_checkout_id for update;
  end if;
  if v_order.id is null and p_payment_id is not null then
    select * into v_order from public.orders where provider_payment_id = p_payment_id for update;
  end if;

  if v_order.id is null then
    v_outcome := 'unknown_order';
  elsif p_checkout_id is not null and v_order.provider_checkout_id is not null and v_order.provider_checkout_id <> p_checkout_id then
    v_outcome := 'checkout_mismatch';
  elsif p_status = 'paid' then
    if p_amount_minor is distinct from v_order.total_minor or upper(p_currency) is distinct from v_order.currency then
      v_outcome := 'amount_mismatch';
    elsif v_order.status = 'paid' then
      v_outcome := 'already_paid';
    elsif v_order.status in ('refunded', 'disputed') then
      v_outcome := 'ignored_terminal';
    else
      -- pending, failed, expired or cancelled: money was captured for this snapshot, so honour it.
      update public.orders
         set status = 'paid', paid_at = now(),
             provider_payment_id = coalesce(provider_payment_id, p_payment_id),
             provider_checkout_id = coalesce(provider_checkout_id, p_checkout_id)
       where id = v_order.id
       returning * into v_order;
      perform private.grant_order(v_order);
      v_outcome := 'granted';
    end if;
  elsif p_status = 'failed' then
    if v_order.status = 'pending' then
      update public.orders set status = 'failed' where id = v_order.id;
      update public.promotion_redemptions set state = 'released' where order_id = v_order.id and state = 'reserved';
      v_outcome := 'marked_failed';
    else
      v_outcome := 'ignored_state';
    end if;
  elsif p_status = 'refunded' then
    if p_amount_minor is not null and p_amount_minor < v_order.total_minor then
      v_outcome := 'partial_refund_needs_review';
    elsif v_order.status = 'refunded' then
      v_outcome := 'already_refunded';
    else
      update public.orders set status = 'refunded' where id = v_order.id;
      perform private.revoke_order(v_order.id, 'refunded');
      v_outcome := 'revoked_refund';
    end if;
  elsif p_status = 'disputed' then
    if v_order.status = 'disputed' then
      v_outcome := 'already_disputed';
    else
      update public.orders set status = 'disputed' where id = v_order.id;
      perform private.revoke_order(v_order.id, 'disputed');
      v_outcome := 'revoked_dispute';
    end if;
  else
    v_outcome := 'ignored_type';
  end if;

  update public.payment_events set order_id = v_order.id, outcome = v_outcome where id = v_event_id;
  return jsonb_build_object('outcome', v_outcome, 'order_id', v_order.id);
end $$;

-- Marks pending orders past their TTL as expired and releases reservations. Returns provider
-- checkout ids so reconcile-payment can expire the hosted sessions too. Access never depends on
-- this job: reservations are time-bounded and pending orders grant nothing.
create or replace function public.expire_stale_orders() returns table (order_id uuid, provider_checkout_id text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with expired as (
    update public.orders o set status = 'expired'
     where o.status = 'pending' and o.expires_at < now()
    returning o.id, o.provider_checkout_id
  ), released as (
    update public.promotion_redemptions r set state = 'released'
      from expired e where r.order_id = e.id and r.state = 'reserved'
    returning r.order_id
  )
  select e.id, e.provider_checkout_id from expired e;
end $$;

-- ---------------------------------------------------------------- media authorization
-- Returns the private object to sign if the caller (anon or member) may view it. The edge
-- function signs with a server-controlled TTL; clients never get storage read permission.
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
  end if;
end $$;

-- Course outline with per-lesson access flags for the current user (catalog + player).
create or replace function public.my_course_access(p_course_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'has_access', private.is_admin() or private.can_access_course(auth.uid(), p_course_id),
    'via_entitlement', exists (select 1 from public.entitlements e where e.user_id = auth.uid() and e.course_id = p_course_id
                                and e.revoked_at is null and (e.ends_at is null or e.ends_at > now())))
$$;

-- ---------------------------------------------------------------- admin operations
create or replace function private.require_admin(p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'reason_required';
  end if;
  perform set_config('drienova.audit_reason', btrim(p_reason), true);
end $$;

create or replace function public.admin_grant_access(
  p_user_id uuid, p_kind public.product_kind, p_product_id uuid, p_reason text, p_days integer default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_days integer;
  v_start timestamptz;
begin
  perform private.require_admin(p_reason);
  if not exists (select 1 from public.profiles where id = p_user_id) then raise exception 'user_not_found'; end if;

  if p_kind = 'course' then
    if not exists (select 1 from public.courses where id = p_product_id) then raise exception 'product_not_found'; end if;
    insert into public.entitlements (user_id, course_id, granted_by, reason, ends_at)
    values (p_user_id, p_product_id, auth.uid(), btrim(p_reason),
            case when p_days is null then null else now() + make_interval(days => p_days) end)
    returning id into v_id;
  else
    select duration_days into v_days from public.plans where id = p_product_id;
    if not found then raise exception 'product_not_found'; end if;
    select greatest(now(), coalesce(max(ends_at), now())) into v_start
      from public.memberships where user_id = p_user_id and plan_id = p_product_id and revoked_at is null;
    insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
    values (p_user_id, p_product_id, v_start, v_start + make_interval(days => coalesce(p_days, v_days)),
            auth.uid(), btrim(p_reason))
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.admin_revoke_access(p_kind text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_reason);
  if p_kind = 'entitlement' then
    update public.entitlements set revoked_at = now(), revoke_reason = btrim(p_reason) where id = p_id and revoked_at is null;
  elsif p_kind = 'membership' then
    update public.memberships set revoked_at = now(), revoke_reason = btrim(p_reason) where id = p_id and revoked_at is null;
  else
    raise exception 'invalid_kind';
  end if;
  if not found then raise exception 'not_found_or_already_revoked'; end if;
end $$;

-- Owner-only: role assignment. The last owner cannot remove their own owner role.
create or replace function public.owner_set_role(p_user_id uuid, p_role public.app_role, p_grant boolean, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform private.require_admin(p_reason);
  if p_grant then
    insert into public.user_roles (user_id, role, granted_by) values (p_user_id, p_role, auth.uid())
    on conflict do nothing;
  else
    if p_role = 'owner' and (select count(*) from public.user_roles where role = 'owner') <= 1 then
      raise exception 'last_owner';
    end if;
    delete from public.user_roles where user_id = p_user_id and role = p_role;
  end if;
end $$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status public.account_status, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_reason);
  if p_user_id = auth.uid() then raise exception 'cannot_change_self'; end if;
  if exists (select 1 from public.user_roles where user_id = p_user_id and role = 'owner') and not private.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.profiles set status = p_status where id = p_user_id;
  if not found then raise exception 'user_not_found'; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
  values (auth.uid(), 'set_status', 'profiles', p_user_id::text, jsonb_build_object('status', p_status), btrim(p_reason));
end $$;

create or replace function public.admin_moderate(p_target_type text, p_target_id uuid,
  p_status public.moderation_status, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_reason);
  if p_target_type = 'post' then
    update public.community_posts set moderation_status = p_status where id = p_target_id;
  elsif p_target_type = 'comment' then
    update public.comments set moderation_status = p_status where id = p_target_id;
  else
    raise exception 'invalid_target';
  end if;
  if not found then raise exception 'not_found'; end if;
  update public.reports set status = 'actioned', resolved_by = auth.uid()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
  values (auth.uid(), 'moderate', p_target_type, p_target_id::text, jsonb_build_object('status', p_status), btrim(p_reason));
end $$;

create or replace function public.admin_find_user(p_query text) returns table (id uuid, email text, display_name text, status public.account_status)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select p.id, u.email::text, p.display_name, p.status
      from public.profiles p join auth.users u on u.id = p.id
     where char_length(btrim(p_query)) >= 3
       and (u.email ilike '%' || btrim(p_query) || '%' or p.display_name ilike '%' || btrim(p_query) || '%')
     order by p.created_at desc limit 20;
end $$;

-- Revenue from verified paid orders only (refunded/disputed excluded). Amounts in centavos.
create or replace function public.admin_revenue_summary(p_from timestamptz, p_to timestamptz)
returns table (day date, paid_orders bigint, gross_minor bigint, discount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select (o.paid_at at time zone 'Asia/Manila')::date, count(*), sum(o.total_minor)::bigint, sum(o.discount_minor)::bigint
      from public.orders o
     where o.status = 'paid' and o.paid_at >= p_from and o.paid_at < p_to
     group by 1 order by 1;
end $$;

-- ---------------------------------------------------------------- EXECUTE grants
revoke all on function public.create_checkout_order(uuid, public.product_kind, uuid, text) from public, anon, authenticated;
revoke all on function public.attach_checkout_session(uuid, text) from public, anon, authenticated;
revoke all on function public.apply_payment_event(text, text, text, text, text, text, integer, text, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.expire_stale_orders() from public, anon, authenticated;
grant execute on function public.create_checkout_order(uuid, public.product_kind, uuid, text) to service_role;
grant execute on function public.attach_checkout_session(uuid, text) to service_role;
grant execute on function public.apply_payment_event(text, text, text, text, text, text, integer, text, boolean, jsonb) to service_role;
grant execute on function public.expire_stale_orders() to service_role;

revoke all on function public.authorize_media(text, uuid) from public;
grant execute on function public.authorize_media(text, uuid) to anon, authenticated, service_role;
revoke all on function public.my_course_access(uuid) from public;
grant execute on function public.my_course_access(uuid) to anon, authenticated;

revoke all on function public.admin_grant_access(uuid, public.product_kind, uuid, text, integer) from public, anon;
revoke all on function public.admin_revoke_access(text, uuid, text) from public, anon;
revoke all on function public.owner_set_role(uuid, public.app_role, boolean, text) from public, anon;
revoke all on function public.admin_set_user_status(uuid, public.account_status, text) from public, anon;
revoke all on function public.admin_moderate(text, uuid, public.moderation_status, text) from public, anon;
revoke all on function public.admin_find_user(text) from public, anon;
revoke all on function public.admin_revenue_summary(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_grant_access(uuid, public.product_kind, uuid, text, integer) to authenticated;
grant execute on function public.admin_revoke_access(text, uuid, text) to authenticated;
grant execute on function public.owner_set_role(uuid, public.app_role, boolean, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, public.account_status, text) to authenticated;
grant execute on function public.admin_moderate(text, uuid, public.moderation_status, text) to authenticated;
grant execute on function public.admin_find_user(text) to authenticated;
grant execute on function public.admin_revenue_summary(timestamptz, timestamptz) to authenticated;

revoke all on all functions in schema private from public;
grant execute on function private.discount_for(public.promotions, integer), private.promotion_applies(public.promotions, public.product_kind, uuid)
  to service_role;
