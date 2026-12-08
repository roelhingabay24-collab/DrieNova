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
