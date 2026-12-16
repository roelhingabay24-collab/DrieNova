-- Receipts: 1 MB limit, checked again when the proof is sent.
--
-- * The payment-receipts bucket now refuses files over 1 MB (was 5 MB). The web app shrinks
--   large screenshots before upload, so buyers rarely meet this limit.
-- * submit_payment_proof reads the size and type Storage recorded for the uploaded object and
--   refuses receipt_too_large / receipt_type_invalid. Everything else is unchanged from
--   20261206001100: same signature, same checks, same audit trail, and an admin still approves
--   every payment with MFA. A receipt is evidence for that review, never proof by itself.

update storage.buckets
   set file_size_limit = 1048576,
       allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
 where id = 'payment-receipts';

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
  v_meta    jsonb;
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
  -- Storage records the size and type it saw on upload. The bucket already refuses larger files;
  -- this repeats the check so a receipt uploaded under the old 5 MB limit cannot be sent now.
  select o.metadata into v_meta from storage.objects o where o.bucket_id = 'payment-receipts' and o.name = p_receipt_path;
  if coalesce((v_meta ->> 'size')::bigint, 0) > 1048576 then raise exception 'receipt_too_large'; end if;
  if v_meta ? 'mimetype'
     and (v_meta ->> 'mimetype') not in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf') then
    raise exception 'receipt_type_invalid';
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

revoke all on function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text, text) from public, anon;
grant execute on function public.submit_payment_proof(uuid, uuid, text, integer, date, text, text, text) to authenticated;
