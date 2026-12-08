-- Staff provision an email-bound invitation. It becomes an Auth user only after password setup.

alter table public.invitations add column requires_password_setup boolean not null default false;

create table private.account_setups (
  invitation_id uuid primary key references public.invitations (id) on delete cascade,
  display_name text not null,
  password_hash bytea not null,
  activation_proof uuid not null default gen_random_uuid()
);
revoke all on private.account_setups from public, anon, authenticated, service_role;

create function public.admin_prepare_account(p_email text, p_display_name text, p_email_verified boolean, p_role text default 'member') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_display_name, ''));
  v_inv public.invitations;
  v_password text;
begin
  if not private.is_admin() or (p_role = 'admin' and not private.is_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('member', 'admin') then raise exception 'role_invalid'; end if;
  if p_email_verified is distinct from true then raise exception 'email_verification_required'; end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalid'; end if;
  if char_length(v_name) not between 2 and 40 then raise exception 'display_name_invalid'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'account_exists'; end if;
  if exists (select 1 from public.invitations where email = v_email and requires_password_setup
             and used_at is null and revoked_at is null and expires_at > now()) then
    raise exception 'account_setup_exists';
  end if;

  v_inv := private.issue_invitation(v_email, '', 3);
  update public.invitations set requires_password_setup = true,
    role = case when p_role = 'admin' then 'admin'::public.app_role end where id = v_inv.id;
  v_password := 'Aa1!' || replace(gen_random_uuid()::text, '-', '');
  insert into private.account_setups (invitation_id, display_name, password_hash)
  values (v_inv.id, v_name, sha256(convert_to(v_password, 'UTF8')));
  return jsonb_build_object('setup_id', v_inv.id, 'email', v_email, 'display_name', v_name, 'role', p_role,
    'expires_at', v_inv.expires_at, 'temporary_password', v_password);
end $$;

-- A server with a verified temporary password gets an internal proof for Auth sign-up.
create function public.verify_account_setup(p_setup_id uuid, p_temporary_password text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', i.email, 'invite_code', i.code, 'proof', s.activation_proof)
  from public.invitations i join private.account_setups s on s.invitation_id = i.id
  where i.id = p_setup_id and i.requires_password_setup
    and i.used_at is null and i.revoked_at is null and i.expires_at > now()
    and s.password_hash = sha256(convert_to(p_temporary_password, 'UTF8'))
    and not exists (select 1 from auth.users u where lower(u.email) = i.email)
  limit 1
$$;

-- Consume the proof in the Auth insert transaction. Strip it before Auth stores user metadata.
create function private.consume_account_setup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  v_proof text := new.raw_user_meta_data ->> 'account_setup_proof';
  v_inv public.invitations;
  v_name text;
begin
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'account_setup_proof';
  select * into v_inv from public.invitations where code = v_code and requires_password_setup;
  if not found then return new; end if;

  if v_inv.email is distinct from lower(new.email) or v_inv.used_at is not null
     or v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_required' using errcode = 'check_violation';
  end if;
  delete from private.account_setups where invitation_id = v_inv.id and activation_proof::text = v_proof
    returning display_name into v_name;
  if not found then raise exception 'invitation_required' using errcode = 'check_violation'; end if;
  new.raw_user_meta_data := jsonb_set(new.raw_user_meta_data, '{display_name}', to_jsonb(v_name));
  return new;
end $$;

create trigger consume_account_setup before insert on auth.users
  for each row execute function private.consume_account_setup();

create or replace function public.check_invitation(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.invitations
    where code = upper(btrim(coalesce(p_code, ''))) and not requires_password_setup
      and used_at is null and revoked_at is null and expires_at > now())
$$;

revoke all on function public.admin_prepare_account(text, text, boolean, text) from public, anon;
grant execute on function public.admin_prepare_account(text, text, boolean, text) to authenticated;
revoke all on function public.verify_account_setup(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_account_setup(uuid, text) to service_role;
revoke all on function private.consume_account_setup() from public;
