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
