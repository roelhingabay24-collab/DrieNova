-- Owner decision 2026-12-19: sign-up asks only for email and password (plus a captcha in the app).
-- The invitation code is entered in a second step, after the account exists.
--
-- DrieNova stays invitation-only, enforced here and not in the browser:
-- * An account without a redeemed invitation is not "active" (private.is_active_user), so it gets no
--   course, membership, video, chart, checkout, receipt or staff access. It can only read its own profile
--   and redeem a code.
-- * A code sent with sign-up (invitation links, staff-prepared username accounts) is still redeemed at once.
-- * A code locked to an email works only for that email, as before.
-- Every account that exists today was created with an invitation, so all are marked as invited.

alter table public.profiles add column invited_at timestamptz;
update public.profiles set invited_at = created_at where invited_at is null;
comment on column public.profiles.invited_at is
  'When this account redeemed an invitation. Null: signed up, waiting for a code; not active until set.';

create or replace function private.is_active_user(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_uid is not null and exists (
    select 1 from public.profiles where id = p_uid and status = 'active' and invited_at is not null)
$$;

-- Uses one invitation for one account: marks it used, marks the account invited, grants the invitation's
-- role (audited). Returns false (or raises, when p_raise) if the code is unusable or locked to another email.
create function private.redeem_invitation_for(p_uid uuid, p_email text, p_code text, p_raise boolean)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invitations;
begin
  select * into v_inv from public.invitations
   where code = upper(btrim(coalesce(p_code, ''))) and used_at is null and revoked_at is null and expires_at > now()
   for update;
  if not found then
    if p_raise then raise exception 'invitation_invalid' using errcode = 'check_violation'; end if;
    return false;
  end if;
  if v_inv.email is not null and v_inv.email <> lower(coalesce(p_email, '')) then
    if p_raise then raise exception 'invitation_email_mismatch' using errcode = 'check_violation'; end if;
    return false;
  end if;

  update public.invitations set used_by = p_uid, used_at = now() where id = v_inv.id;
  update public.profiles set invited_at = now() where id = p_uid;

  if v_inv.role is not null then
    insert into public.user_roles (user_id, role, granted_by) values (p_uid, v_inv.role, v_inv.created_by)
    on conflict do nothing;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
    values (v_inv.created_by, 'grant_role', 'user_roles', p_uid::text,
            jsonb_build_object('role', v_inv.role, 'invitation_id', v_inv.id), 'Granted by role invitation');
  end if;
  return true;
end $$;
revoke all on function private.redeem_invitation_for(uuid, text, text, boolean) from public;

-- Sign-up no longer requires a code. A usable code sent with sign-up is redeemed at once; otherwise the
-- account waits for public.redeem_invitation.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
  v_code text := btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', ''));
begin
  if char_length(v_name) < 2 then
    v_name := 'Member ' || left(new.id::text, 8);
  end if;
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;
  if v_code <> '' then
    perform private.redeem_invitation_for(new.id, new.email, v_code, false);
  end if;
  return new;
end $$;

-- The second step: a signed-in account that has not redeemed an invitation enters its code.
create function public.redeem_invitation(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = v_uid and invited_at is not null) then
    raise exception 'invitation_already_redeemed' using errcode = 'check_violation';
  end if;
  select email into v_email from auth.users where id = v_uid;
  perform private.redeem_invitation_for(v_uid, v_email, p_code, true);
end $$;
revoke all on function public.redeem_invitation(text) from public, anon;
grant execute on function public.redeem_invitation(text) to authenticated;
