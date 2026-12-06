-- Invitations that carry a role (owner request, 2026-12-06).
--
-- The owner can invite someone as an admin; when that person signs up with the code, the admin role
-- is granted in the same sign-up transaction. Member invitations (role null) work as before.
-- Only the owner may issue admin invitations, matching owner_set_role. Owner invitations are not possible:
-- an extra owner is still granted only through owner_set_role.

alter table public.invitations
  add column role public.app_role check (role is null or role = 'admin');

-- The old three-argument version is replaced; dropping it avoids an ambiguous overload for PostgREST.
drop function public.admin_create_invitation(text, text, integer);

create function public.admin_create_invitation(
  p_email text default null, p_note text default '', p_days integer default 14, p_role text default 'member')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.invitations;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  if p_role is null or p_role not in ('member', 'admin') then raise exception 'role_invalid'; end if;
  if p_role = 'admin' and not private.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_email is not null and btrim(p_email) <> '' and lower(btrim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email_invalid';
  end if;
  v_row := private.issue_invitation(p_email, p_note, p_days);
  if p_role = 'admin' then
    update public.invitations set role = 'admin' where id = v_row.id returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'code', v_row.code, 'expires_at', v_row.expires_at, 'role', coalesce(v_row.role::text, 'member'));
end $$;

-- Sign-up: as before, plus the invitation's role (if any), recorded in the audit log.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  v_inv public.invitations;
begin
  select * into v_inv from public.invitations
   where code = v_code and used_at is null and revoked_at is null and expires_at > now()
   for update;
  if not found or (v_inv.email is not null and v_inv.email <> lower(coalesce(new.email, ''))) then
    raise exception 'invitation_required' using errcode = 'check_violation';
  end if;
  update public.invitations set used_by = new.id, used_at = now() where id = v_inv.id;

  if char_length(v_name) < 2 then
    v_name := 'Member ' || left(new.id::text, 8);
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;

  if v_inv.role is not null then
    insert into public.user_roles (user_id, role, granted_by) values (new.id, v_inv.role, v_inv.created_by)
    on conflict do nothing;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
    values (v_inv.created_by, 'grant_role', 'user_roles', new.id::text,
            jsonb_build_object('role', v_inv.role, 'invitation_id', v_inv.id), 'Granted by role invitation');
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function public.admin_create_invitation(text, text, integer, text) from public, anon;
grant execute on function public.admin_create_invitation(text, text, integer, text) to authenticated;
revoke all on function private.handle_new_user() from public;
