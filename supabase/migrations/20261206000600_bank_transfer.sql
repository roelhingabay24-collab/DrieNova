-- Direct bank transfer ("manual") payments.
--
-- The buyer gets a pending order with a payment code, transfers to one of the owner's bank or
-- e-wallet accounts, and submits the transfer reference plus a receipt. An admin verifies it against
-- the bank statement and approves or rejects. Approval runs the SAME grant path as gateway payments
-- (private.grant_order) and records a payment_events row, so a gateway such as PayMongo can be
-- switched back on later as another provider without restructuring orders, grants or reporting.
--
-- Duplicate protection (database-enforced):
--   * one open (submitted or approved) proof per order;
--   * a transfer reference can be used once per receiving account (case and punctuation ignored);
--   * a receipt file can be used once (SHA-256 of the file, computed in the browser: an extra
--     signal for the reviewer, not proof on its own).
-- Receipts live in a private bucket. Members can only upload into their own folder and never
-- update or delete; admins can read them through short-lived signed URLs.

create type public.payment_account_kind as enum ('bank', 'ewallet');
create type public.payment_submission_status as enum ('submitted', 'approved', 'rejected');

-- ---------------------------------------------------------------- receiving accounts
create table public.payment_accounts (
  id             uuid primary key default gen_random_uuid(),
  kind           public.payment_account_kind not null default 'bank',
  label          text not null check (char_length(label) between 2 and 60),
  account_name   text not null check (char_length(account_name) between 2 and 100),
  account_number text not null check (char_length(account_number) between 4 and 40),
  qr_path        text check (qr_path is null or qr_path ~ '^payment-qr/[A-Za-z0-9/_.-]+$'),
  instructions   text not null default '' check (char_length(instructions) <= 500),
  enabled        boolean not null default false,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- proofs of payment
create table public.payment_submissions (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders (id) on delete restrict,
  user_id            uuid not null references auth.users (id) on delete restrict,
  payment_account_id uuid not null references public.payment_accounts (id) on delete restrict,
  reference_number   text not null check (char_length(btrim(reference_number)) between 4 and 64),
  reference_key      text generated always as (lower(regexp_replace(reference_number, '[^A-Za-z0-9]', '', 'g'))) stored,
  amount_minor       integer not null check (amount_minor > 0),
  paid_on            date not null,
  receipt_path       text not null,
  receipt_sha256     text not null check (receipt_sha256 ~ '^[0-9a-f]{64}$'),
  status             public.payment_submission_status not null default 'submitted',
  review_note        text,
  reviewed_by        uuid references auth.users (id),
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((status = 'submitted') = (reviewed_at is null))
);
create unique index payment_submissions_open_per_order_uidx on public.payment_submissions (order_id) where status in ('submitted', 'approved');
create unique index payment_submissions_reference_uidx on public.payment_submissions (payment_account_id, reference_key) where status <> 'rejected';
create unique index payment_submissions_receipt_uidx on public.payment_submissions (receipt_sha256) where status <> 'rejected';
create index payment_submissions_status_idx on public.payment_submissions (status, created_at);
create index payment_submissions_user_idx on public.payment_submissions (user_id, created_at desc);

create trigger touch_payment_accounts before update on public.payment_accounts
  for each row execute function private.touch_updated_at();
create trigger touch_payment_submissions before update on public.payment_submissions
  for each row execute function private.touch_updated_at();
create trigger audit_row after insert or update or delete on public.payment_accounts
  for each row execute function private.audit_row();
create trigger audit_row after insert or update or delete on public.payment_submissions
  for each row execute function private.audit_row();

-- An order whose proof is under review must not expire or be superseded by a newer checkout.
create or replace function private.guard_order_under_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'pending' and new.status in ('cancelled', 'expired', 'failed')
     and exists (select 1 from public.payment_submissions s where s.order_id = old.id and s.status = 'submitted') then
    raise exception 'payment_under_review';
  end if;
  return new;
end $$;
create trigger guard_order_under_review before update of status on public.orders
  for each row execute function private.guard_order_under_review();

-- Same as before, but orders with a proof under review are left alone.
create or replace function public.expire_stale_orders() returns table (order_id uuid, provider_checkout_id text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with expired as (
    update public.orders o set status = 'expired'
     where o.status = 'pending' and o.expires_at < now()
       and not exists (select 1 from public.payment_submissions s where s.order_id = o.id and s.status = 'submitted')
    returning o.id, o.provider_checkout_id
  ), released as (
    update public.promotion_redemptions r set state = 'released'
      from expired e where r.order_id = e.id and r.state = 'reserved'
    returning r.order_id
  )
  select e.id, e.provider_checkout_id from expired e;
end $$;

-- ---------------------------------------------------------------- settings
insert into public.settings (key, value, description) values
  ('manual_order_ttl_hours', '72', 'Hours a bank-transfer order stays open for payment before it expires. Orders with a proof under review never expire.')
on conflict (key) do nothing;

create or replace function private.validate_setting() returns trigger
language plpgsql set search_path = '' as $$
declare
  ranges constant jsonb := '{
    "trade_visibility_days": [1, 365],
    "checkout_order_ttl_minutes": [5, 1440],
    "checkout_min_total_minor": [100, 100000000],
    "manual_order_ttl_hours": [1, 720],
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

-- ---------------------------------------------------------------- buyer: start a bank transfer
-- Prices, promotions and the order snapshot come from create_checkout_order, exactly as for a
-- gateway checkout. Only the provider and the payment window differ.
create or replace function public.start_bank_transfer(p_kind public.product_kind, p_product_id uuid, p_promo_code text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_quote   jsonb;
  v_order   uuid;
  v_expires timestamptz := now() + make_interval(hours => private.setting_int('manual_order_ttl_hours', 72));
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.orders o join public.order_items i on i.order_id = o.id
              join public.payment_submissions s on s.order_id = o.id and s.status = 'submitted'
             where o.user_id = v_uid and o.status = 'pending' and i.product_id = p_product_id) then
    raise exception 'payment_under_review';
  end if;
  if not public.register_checkout_attempt(v_uid, 10, 10) then raise exception 'rate_limited'; end if;

  v_quote := public.create_checkout_order(v_uid, p_kind, p_product_id, p_promo_code);
  v_order := (v_quote ->> 'order_id')::uuid;
  update public.orders set provider = 'manual', expires_at = v_expires where id = v_order;
  update public.promotion_redemptions set reserved_until = v_expires where order_id = v_order;
  return v_quote || jsonb_build_object('expires_at', v_expires, 'payment_code', private.payment_code(v_order));
end $$;

-- Short code the buyer writes in the transfer note, so the admin can match the bank statement line.
create or replace function private.payment_code(p_order_id uuid) returns text
language sql immutable set search_path = '' as $$
  select 'DN-' || upper(left(replace(p_order_id::text, '-', ''), 8))
$$;

-- ---------------------------------------------------------------- buyer: submit proof
create or replace function public.submit_payment_proof(
  p_order_id uuid, p_account_id uuid, p_reference text, p_amount_minor integer,
  p_paid_on date, p_receipt_path text, p_receipt_sha256 text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_order public.orders;
  v_id    uuid;
  v_constraint text;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if not private.is_active_user(v_uid) then raise exception 'account_inactive'; end if;

  select * into v_order from public.orders where id = p_order_id and user_id = v_uid for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_order.provider <> 'manual' then raise exception 'not_bank_transfer'; end if;
  if v_order.status <> 'pending' then raise exception 'order_not_pending'; end if;
  if exists (select 1 from public.payment_submissions where order_id = p_order_id and status in ('submitted', 'approved')) then
    raise exception 'proof_already_submitted';
  end if;
  if (select count(*) from public.payment_submissions where order_id = p_order_id) >= 5 then
    raise exception 'too_many_attempts';
  end if;
  if not exists (select 1 from public.payment_accounts where id = p_account_id and enabled) then
    raise exception 'account_unavailable';
  end if;
  if p_amount_minor is distinct from v_order.total_minor then raise exception 'amount_mismatch'; end if;
  if p_paid_on is null or p_paid_on < current_date - 30 or p_paid_on > current_date + 1 then
    raise exception 'paid_on_invalid';
  end if;
  -- The receipt must already be uploaded, inside this buyer's folder for this order.
  if p_receipt_path is null
     or p_receipt_path !~ ('^' || v_uid::text || '/' || p_order_id::text || '/[A-Za-z0-9._-]{1,80}$')
     or not exists (select 1 from storage.objects where bucket_id = 'payment-receipts' and name = p_receipt_path) then
    raise exception 'receipt_missing';
  end if;

  begin
    insert into public.payment_submissions
      (order_id, user_id, payment_account_id, reference_number, amount_minor, paid_on, receipt_path, receipt_sha256)
    values (p_order_id, v_uid, p_account_id, btrim(p_reference), p_amount_minor, p_paid_on, p_receipt_path, lower(p_receipt_sha256))
    returning id into v_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'payment_submissions_reference_uidx' then raise exception 'duplicate_reference'; end if;
    if v_constraint = 'payment_submissions_receipt_uidx' then raise exception 'duplicate_receipt'; end if;
    raise exception 'proof_already_submitted';
  end;
  return v_id;
end $$;

-- ---------------------------------------------------------------- admin: verify
-- p_note is the audit reason (required, 5+ characters). Approval checks the amount again and
-- grants through private.grant_order, the same path a gateway webhook uses.
create or replace function public.admin_review_payment(p_submission_id uuid, p_approve boolean, p_note text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_sub   public.payment_submissions;
  v_order public.orders;
begin
  perform private.require_admin(p_note);

  select * into v_sub from public.payment_submissions where id = p_submission_id for update;
  if not found then raise exception 'submission_not_found'; end if;
  if v_sub.status <> 'submitted' then raise exception 'already_reviewed'; end if;
  select * into v_order from public.orders where id = v_sub.order_id for update;

  if p_approve then
    if v_order.status = 'paid' then raise exception 'already_paid'; end if;
    if v_order.status in ('refunded', 'disputed') then raise exception 'order_terminal'; end if;
    if v_sub.amount_minor <> v_order.total_minor then raise exception 'amount_mismatch'; end if;

    update public.payment_submissions
       set status = 'approved', review_note = btrim(p_note), reviewed_by = auth.uid(), reviewed_at = now()
     where id = v_sub.id;
    update public.orders
       set status = 'paid', paid_at = now(), provider = 'manual', provider_payment_id = 'manual:' || v_sub.id
     where id = v_order.id
     returning * into v_order;
    perform private.grant_order(v_order);
    insert into public.payment_events (provider, provider_event_id, event_type, order_id, amount_minor, currency, livemode, outcome, metadata)
    values ('manual', 'submission:' || v_sub.id, 'manual.approved', v_order.id, v_sub.amount_minor, v_order.currency, true, 'granted',
            jsonb_build_object('submission_id', v_sub.id, 'reviewer', auth.uid(), 'reference', v_sub.reference_number));
  else
    update public.payment_submissions
       set status = 'rejected', review_note = btrim(p_note), reviewed_by = auth.uid(), reviewed_at = now()
     where id = v_sub.id;
    insert into public.payment_events (provider, provider_event_id, event_type, order_id, amount_minor, currency, livemode, outcome, metadata)
    values ('manual', 'submission:' || v_sub.id, 'manual.rejected', v_order.id, v_sub.amount_minor, v_order.currency, true, 'rejected',
            jsonb_build_object('submission_id', v_sub.id, 'reviewer', auth.uid()));
  end if;

  insert into public.notifications (user_id, type, payload)
  values (v_sub.user_id, case when p_approve then 'payment_approved' else 'payment_rejected' end,
          jsonb_build_object('order_id', v_order.id, 'note', btrim(p_note)));
  return jsonb_build_object('outcome', case when p_approve then 'approved' else 'rejected' end, 'order_id', v_order.id);
end $$;

-- ---------------------------------------------------------------- receipts bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('payment-receipts', 'payment-receipts', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "members upload own payment receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and split_part(name, '/', 1) = auth.uid()::text and private.is_active_user(auth.uid()));
create policy "members read own receipts, admins read all" on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and (split_part(name, '/', 1) = auth.uid()::text or private.is_admin()));
-- No update or delete policy: receipts are evidence and stay as submitted.

-- ---------------------------------------------------------------- grants and RLS
alter table public.payment_accounts enable row level security;
alter table public.payment_submissions enable row level security;

grant select, insert, update on public.payment_accounts to authenticated;
grant select on public.payment_submissions to authenticated;

create policy payment_accounts_read on public.payment_accounts for select to authenticated
  using (enabled or private.is_admin());
create policy payment_accounts_admin_insert on public.payment_accounts for insert to authenticated
  with check (private.is_admin());
create policy payment_accounts_admin_update on public.payment_accounts for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy payment_submissions_read on public.payment_submissions for select to authenticated
  using (user_id = auth.uid() or private.is_admin());

revoke all on function public.start_bank_transfer(public.product_kind, uuid, text) from public, anon;
revoke all on function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text) from public, anon;
revoke all on function public.admin_review_payment(uuid, boolean, text) from public, anon;
grant execute on function public.start_bank_transfer(public.product_kind, uuid, text) to authenticated;
grant execute on function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text) to authenticated;
grant execute on function public.admin_review_payment(uuid, boolean, text) to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.payment_code(uuid) to authenticated;
