-- Hardening found in self-review:
-- 1. Checkout rate limiting must count attempts, not orders: an invalid promo code is rejected
--    before an order exists, so counting orders allowed unlimited promo-code guessing.
-- 2. Settings values are range-checked so a mistyped value cannot break publishing or checkout.

create table private.checkout_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index checkout_attempts_user_created_idx on private.checkout_attempts (user_id, created_at desc);

-- Records an attempt and reports whether the user is still under the limit. service_role only.
create or replace function public.register_checkout_attempt(p_user_id uuid, p_limit integer default 10, p_window_minutes integer default 10)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from private.checkout_attempts where created_at < now() - interval '1 day';
  select count(*) into v_count from private.checkout_attempts
   where user_id = p_user_id and created_at > now() - make_interval(mins => p_window_minutes);
  if v_count >= p_limit then
    return false;
  end if;
  insert into private.checkout_attempts (user_id) values (p_user_id);
  return true;
end $$;

revoke all on function public.register_checkout_attempt(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.register_checkout_attempt(uuid, integer, integer) to service_role;

create or replace function private.validate_setting() returns trigger
language plpgsql set search_path = '' as $$
declare
  ranges constant jsonb := '{
    "trade_visibility_days": [1, 365],
    "checkout_order_ttl_minutes": [5, 1440],
    "checkout_min_total_minor": [100, 100000000],
    "signed_url_ttl_seconds": [30, 3600],
    "community_posts_per_hour": [1, 1000],
    "community_comments_per_hour": [1, 5000]
  }';
  r jsonb := ranges -> new.key;
  v numeric;
begin
  if r is not null then
    if jsonb_typeof(new.value) <> 'number' then
      raise exception 'Setting % must be a number', new.key using errcode = 'check_violation';
    end if;
    v := (new.value #>> '{}')::numeric;
    if v <> trunc(v) or v < (r ->> 0)::numeric or v > (r ->> 1)::numeric then
      raise exception 'Setting % must be a whole number from % to %', new.key, r ->> 0, r ->> 1 using errcode = 'check_violation';
    end if;
  elsif new.key = 'community_requires_membership' and jsonb_typeof(new.value) <> 'boolean' then
    raise exception 'Setting % must be true or false', new.key using errcode = 'check_violation';
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;

create trigger validate_setting before insert or update on public.settings
  for each row execute function private.validate_setting();

revoke all on all functions in schema private from public;
