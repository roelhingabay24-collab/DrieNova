-- Payment configuration and checkout (owner brief "Payment UI/UX and Verification Enhancement", 2026-12-06).
--
-- * Payment methods (payment_accounts) get an optional logo. Admins already add, edit, hide and re-order
--   them and set QR images; every change is written to audit_logs by the existing audit_row trigger,
--   which the admin page now shows as the configuration history.
-- * Each proof of payment keeps a snapshot of the account it was paid to (name, number, label, QR and
--   logo paths at that moment). Editing or hiding an account later never changes what an existing
--   order shows, so reconciliation always uses the details the buyer actually saw. Replaced QR and logo
--   files are kept in storage for the same reason.
-- * Buyers can add optional remarks to a proof.
-- * Checkout text the owner can change without code: the approval time shown to buyers and a checkout
--   note. Members cannot read settings, so public.payment_guidance() returns only these values.
--
-- Unchanged: verification is manual (admin with MFA) and approval still runs private.grant_order. No
-- automatic verification source exists yet; see docs/decisions/0008-payment-verification-options.md.

-- ---------------------------------------------------------------- payment methods
alter table public.payment_accounts
  add column logo_path text check (logo_path is null or logo_path ~ '^payment-logos/[A-Za-z0-9/_.-]+$');

-- ---------------------------------------------------------------- proof snapshots and remarks
alter table public.payment_submissions
  add column remarks text check (remarks is null or char_length(remarks) <= 500),
  add column account_snapshot jsonb;

update public.payment_submissions s
   set account_snapshot = jsonb_build_object(
         'label', a.label, 'kind', a.kind, 'account_name', a.account_name, 'account_number', a.account_number,
         'qr_path', a.qr_path, 'logo_path', a.logo_path)
  from public.payment_accounts a
 where a.id = s.payment_account_id and s.account_snapshot is null;

alter table public.payment_submissions alter column account_snapshot set not null;
alter table public.payment_submissions add constraint payment_submissions_snapshot_shape
  check (jsonb_typeof(account_snapshot) = 'object' and account_snapshot ? 'account_number' and account_snapshot ? 'account_name');

-- Evidence never changes after it is sent: only the review fields may be updated (by admin_review_payment).
create or replace function private.guard_submission_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.order_id, new.user_id, new.payment_account_id, new.reference_number, new.amount_minor, new.paid_on,
      new.receipt_path, new.receipt_sha256, new.remarks, new.account_snapshot, new.created_at)
     is distinct from
     (old.order_id, old.user_id, old.payment_account_id, old.reference_number, old.amount_minor, old.paid_on,
      old.receipt_path, old.receipt_sha256, old.remarks, old.account_snapshot, old.created_at) then
    raise exception 'evidence_immutable';
  end if;
  return new;
end $$;
create trigger guard_submission_evidence before update on public.payment_submissions
  for each row execute function private.guard_submission_evidence();

-- ---------------------------------------------------------------- buyer: submit proof (adds remarks + snapshot)
drop function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text);

create or replace function public.submit_payment_proof(
  p_order_id uuid, p_account_id uuid, p_reference text, p_amount_minor integer,
  p_paid_on date, p_receipt_path text, p_receipt_sha256 text, p_remarks text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_order   public.orders;
  v_account public.payment_accounts;
  v_id      uuid;
  v_remarks text := nullif(btrim(coalesce(p_remarks, '')), '');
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
  select * into v_account from public.payment_accounts where id = p_account_id and enabled;
  if not found then raise exception 'account_unavailable'; end if;
  if p_amount_minor is distinct from v_order.total_minor then raise exception 'amount_mismatch'; end if;
  if p_paid_on is null or p_paid_on < current_date - 30 or p_paid_on > current_date + 1 then
    raise exception 'paid_on_invalid';
  end if;
  if v_remarks is not null and char_length(v_remarks) > 500 then raise exception 'remarks_too_long'; end if;
  if p_receipt_path is null
     or p_receipt_path !~ ('^' || v_uid::text || '/' || p_order_id::text || '/[A-Za-z0-9._-]{1,80}$')
     or not exists (select 1 from storage.objects where bucket_id = 'payment-receipts' and name = p_receipt_path) then
    raise exception 'receipt_missing';
  end if;

  begin
    insert into public.payment_submissions
      (order_id, user_id, payment_account_id, reference_number, amount_minor, paid_on, receipt_path, receipt_sha256,
       remarks, account_snapshot)
    values (p_order_id, v_uid, p_account_id, btrim(p_reference), p_amount_minor, p_paid_on, p_receipt_path, lower(p_receipt_sha256),
            v_remarks,
            jsonb_build_object('label', v_account.label, 'kind', v_account.kind, 'account_name', v_account.account_name,
                               'account_number', v_account.account_number, 'qr_path', v_account.qr_path, 'logo_path', v_account.logo_path))
    returning id into v_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'payment_submissions_reference_uidx' then raise exception 'duplicate_reference'; end if;
    if v_constraint = 'payment_submissions_receipt_uidx' then raise exception 'duplicate_receipt'; end if;
    raise exception 'proof_already_submitted';
  end;
  return v_id;
end $$;

-- ---------------------------------------------------------------- checkout text the owner controls
insert into public.settings (key, value, description) values
  ('payment_review_eta', '"Within 1 business day"', 'How long payment verification usually takes, as shown to buyers at checkout (up to 60 characters).'),
  ('payment_checkout_note', '"We review your payment and activate your access once the transfer appears in our account. You will get a notification when it is approved."', 'Shown to buyers under "Wait for verification" at checkout (up to 500 characters).')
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
  texts constant jsonb := '{ "payment_review_eta": [3, 60], "payment_checkout_note": [0, 500] }';
  r jsonb := ranges -> new.key;
  t jsonb := texts -> new.key;
  v numeric;
  n integer;
begin
  if r is not null then
    if jsonb_typeof(new.value) <> 'number' then
      raise exception 'Setting % must be a number', new.key using errcode = 'check_violation';
    end if;
    v := (new.value #>> '{}')::numeric;
    if v <> trunc(v) or v < (r ->> 0)::numeric or v > (r ->> 1)::numeric then
      raise exception 'Setting % must be a whole number from % to %', new.key, r ->> 0, r ->> 1 using errcode = 'check_violation';
    end if;
  elsif t is not null then
    if jsonb_typeof(new.value) <> 'string' then
      raise exception 'Setting % must be text', new.key using errcode = 'check_violation';
    end if;
    new.value := to_jsonb(btrim(new.value #>> '{}'));
    n := char_length(new.value #>> '{}');
    if n < (t ->> 0)::integer or n > (t ->> 1)::integer then
      raise exception 'Setting % must be % to % characters', new.key, t ->> 0, t ->> 1 using errcode = 'check_violation';
    end if;
  elsif new.key = 'community_requires_membership' and jsonb_typeof(new.value) <> 'boolean' then
    raise exception 'Setting % must be true or false', new.key using errcode = 'check_violation';
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  return new;
end $$;

create or replace function public.payment_guidance() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_ttl_hours', private.setting_int('manual_order_ttl_hours', 72),
    'review_eta', coalesce((select value #>> '{}' from public.settings where key = 'payment_review_eta'), 'Within 1 business day'),
    'checkout_note', coalesce((select value #>> '{}' from public.settings where key = 'payment_checkout_note'), ''))
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text, text) from public, anon;
grant execute on function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text, text) to authenticated;
revoke all on function public.payment_guidance() from public, anon;
grant execute on function public.payment_guidance() to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.payment_code(uuid) to authenticated;
grant execute on function
  private.trade_is_visible(timestamptz, timestamptz), private.can_view_trades(uuid), private.can_use_community(uuid),
  private.is_blocked_by_me(uuid), private.video_is_live(timestamptz, timestamptz), private.can_watch_video(uuid, uuid)
  to anon, authenticated;
