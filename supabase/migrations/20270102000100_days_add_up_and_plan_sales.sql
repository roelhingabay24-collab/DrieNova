-- 1. Membership days always add up, also when a member moves to another plan (owner, 2027-01-02).
-- 2. Plan sales with an end date: a sale is an automatic promotion for one plan, so checkout already honours it.
-- 3. When a lesson was published, for the "New" label on the member home.
-- Nothing existing is changed: periods, orders, course purchases and promotions stay as they are.

-- ---------------------------------------------------------------- membership days
-- The new plan starts when the member's period of that same plan ends, or now. It ends after all the days the
-- member still has, whatever the plan, plus the new ones: 20 days left and a 365-day plan end in 385 days.
create function private.next_membership_period(p_uid uuid, p_plan_id uuid, p_days integer, out starts_at timestamptz, out ends_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  -- One approval at a time per member, so two at once cannot count the same days.
  perform 1 from public.profiles where id = p_uid for update;
  select greatest(now(), coalesce(max(m.ends_at) filter (where m.plan_id = p_plan_id), now())),
         greatest(now(), coalesce(max(m.ends_at), now())) + make_interval(days => p_days)
    into starts_at, ends_at
    from public.memberships m where m.user_id = p_uid and m.revoked_at is null;
end $$;

-- Same as before (20261231000200), except for the membership period.
create or replace function private.grant_order(p_order public.orders) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_item public.order_items;
begin
  for v_item in select * from public.order_items where order_id = p_order.id loop
    if v_item.product_kind = 'course' then
      insert into public.entitlements (user_id, course_id, source_order_id)
      values (p_order.user_id, v_item.product_id, p_order.id)
      on conflict (source_order_id, course_id) where source_order_id is not null do nothing;
    elsif v_item.product_kind = 'mentorship' then
      -- Approved after the session ended: the payment is kept as a credit, not lost.
      update public.mentorship_bookings b
         set status = case when m.status = 'open' and m.ends_at > now() then 'confirmed' else 'credit' end
        from public.mentorship_sessions m
       where b.order_id = p_order.id and m.id = b.session_id and b.status = 'held';
    else
      insert into public.memberships (user_id, plan_id, starts_at, ends_at, order_id)
      select p_order.user_id, v_item.product_id, p.starts_at, p.ends_at, p_order.id
        from private.next_membership_period(p_order.user_id, v_item.product_id, coalesce(v_item.duration_days, 30)) p
      on conflict (order_id) do nothing;
    end if;
  end loop;

  update public.promotion_redemptions set state = 'committed' where order_id = p_order.id;
  insert into public.notifications (user_id, type, payload)
  values (p_order.user_id, 'order_paid', jsonb_build_object('order_id', p_order.id));
end $$;

-- Same as before (20261206000300), except for the membership period.
create or replace function public.admin_grant_access(
  p_user_id uuid, p_kind public.product_kind, p_product_id uuid, p_reason text, p_days integer default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_days integer;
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
    insert into public.memberships (user_id, plan_id, starts_at, ends_at, granted_by, reason)
    select p_user_id, p_product_id, p.starts_at, p.ends_at, auth.uid(), btrim(p_reason)
      from private.next_membership_period(p_user_id, p_product_id, coalesce(p_days, v_days)) p
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- plan sales
alter table public.promotions add column is_plan_sale boolean not null default false;
alter table public.promotions add constraint promotions_plan_sale check (
  not is_plan_sale or (scope = 'plan' and code is null and discount_type = 'fixed' and ends_at is not null));
create unique index promotions_one_sale_per_plan on public.promotions (scope_product_id) where is_plan_sale and enabled;

-- Errors: forbidden, product_not_found, sale_price_invalid, sale_time_invalid.
create function public.admin_set_plan_sale(p_plan_id uuid, p_sale_price_minor integer, p_starts_at timestamptz, p_ends_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_price integer;
  v_id uuid;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  select price_minor into v_price from public.plans where id = p_plan_id for update;
  if not found then raise exception 'product_not_found'; end if;
  if p_sale_price_minor is null or p_sale_price_minor >= v_price
     or p_sale_price_minor < private.setting_int('checkout_min_total_minor', 2000) then raise exception 'sale_price_invalid'; end if;
  if p_ends_at is null or p_ends_at <= now() or p_ends_at <= coalesce(p_starts_at, now()) then raise exception 'sale_time_invalid'; end if;

  -- A sale that already ended is history: it keeps its own row, and a new sale gets a new one.
  update public.promotions set enabled = false
   where is_plan_sale and enabled and scope_product_id = p_plan_id and ends_at <= now();
  update public.promotions set discount_value = v_price - p_sale_price_minor, starts_at = p_starts_at, ends_at = p_ends_at
   where is_plan_sale and enabled and scope_product_id = p_plan_id returning id into v_id;
  if v_id is null then
    insert into public.promotions (label, enabled, discount_type, discount_value, scope, scope_product_id, starts_at, ends_at, is_plan_sale)
    values ('Sale', true, 'fixed', v_price - p_sale_price_minor, 'plan', p_plan_id, p_starts_at, p_ends_at, true) returning id into v_id;
  end if;
  return v_id;
end $$;

create function public.admin_end_plan_sale(p_plan_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.promotions set enabled = false where is_plan_sale and enabled and scope_product_id = p_plan_id;
end $$;

-- What the plans cost this visitor right now with the automatic promotion checkout would use. The choice must stay
-- the same as in create_checkout_order: the largest discount, then no offer if it is used up or this person had it.
create function public.plan_offers() returns table (plan_id uuid, total_minor integer, label text, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.price_minor - private.discount_for(b.best, p.price_minor), (b.best).label, (b.best).ends_at
    from public.plans p
    cross join lateral (
      select pr from public.promotions pr
       where pr.code is null and private.promotion_applies(pr, 'plan', p.id) and private.discount_for(pr, p.price_minor) > 0
       order by private.discount_for(pr, p.price_minor) desc, pr.id limit 1) b(best)
   where p.enabled
     and p.price_minor - private.discount_for(b.best, p.price_minor) >= private.setting_int('checkout_min_total_minor', 2000)
     and ((b.best).max_redemptions is null or private.promotion_in_use((b.best).id) < (b.best).max_redemptions)
     and not exists (select 1 from public.promotion_redemptions r
                      where r.promotion_id = (b.best).id and r.user_id = auth.uid() and r.state = 'committed')
$$;

-- ---------------------------------------------------------------- lessons
alter table public.lessons add column published_at timestamptz;
create function private.stamp_lesson_published() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end $$;
create trigger stamp_published before insert or update of status on public.lessons
  for each row execute function private.stamp_lesson_published();

-- ---------------------------------------------------------------- grants
revoke all on function private.next_membership_period(uuid, uuid, integer), private.stamp_lesson_published() from public;
revoke all on function public.admin_set_plan_sale(uuid, integer, timestamptz, timestamptz), public.admin_end_plan_sale(uuid), public.plan_offers() from public, anon;
grant execute on function public.admin_set_plan_sale(uuid, integer, timestamptz, timestamptz), public.admin_end_plan_sale(uuid) to authenticated;
grant execute on function public.plan_offers() to anon, authenticated;
