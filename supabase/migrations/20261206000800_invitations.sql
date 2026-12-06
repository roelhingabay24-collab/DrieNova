-- Invitation-only membership (owner requirement, 2026-12-06).
--
-- Every new account needs a valid invitation code. This is enforced in the auth.users insert
-- trigger, so hiding the sign-up form is not the only control: a direct sign-up call through the
-- Auth API without a valid code is refused. Visitors may request an invitation; admins approve
-- requests (which issues a code, optionally locked to the request's email) or issue codes directly.
--
-- Bootstrapping the first owner: insert one invitation in the SQL editor before signing up
-- (see docs/deployment.md, step 6).

create type public.invitation_request_status as enum ('pending', 'invited', 'declined');

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-F0-9]{12}$'),
  email       text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+$')),
  note        text not null default '' check (char_length(note) <= 200),
  expires_at  timestamptz not null default now() + interval '14 days',
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  used_by     uuid unique references auth.users (id) on delete set null,
  used_at     timestamptz,
  revoked_at  timestamptz,
  updated_at  timestamptz not null default now(),
  check (used_by is null or used_at is not null)
);
create index invitations_created_idx on public.invitations (created_at desc);

create table public.invitation_requests (
  id            uuid primary key default gen_random_uuid(),
  full_name     text not null check (char_length(btrim(full_name)) between 2 and 80),
  email         text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  about         text not null default '' check (char_length(about) <= 1000),
  status        public.invitation_request_status not null default 'pending',
  invitation_id uuid references public.invitations (id),
  review_note   text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by   uuid references auth.users (id),
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((status = 'pending') = (reviewed_at is null))
);
-- One open request per email address.
create unique index invitation_requests_pending_email_uidx on public.invitation_requests (lower(email)) where status = 'pending';
create index invitation_requests_status_idx on public.invitation_requests (status, created_at);

create trigger touch_invitations before update on public.invitations
  for each row execute function private.touch_updated_at();
create trigger touch_invitation_requests before update on public.invitation_requests
  for each row execute function private.touch_updated_at();
create trigger audit_row after insert or update or delete on public.invitations
  for each row execute function private.audit_row();
create trigger audit_row after update or delete on public.invitation_requests
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------- helpers
create or replace function private.new_invitation_code() returns text
language sql volatile set search_path = '' as $$
  select upper(left(replace(gen_random_uuid()::text, '-', ''), 12))
$$;

create or replace function private.issue_invitation(p_email text, p_note text, p_days integer) returns public.invitations
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.invitations;
begin
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'invitation_days_invalid'; end if;
  insert into public.invitations (code, email, note, expires_at, created_by)
  values (private.new_invitation_code(), nullif(lower(btrim(coalesce(p_email, ''))), ''), left(btrim(coalesce(p_note, '')), 200),
          now() + make_interval(days => p_days), auth.uid())
  returning * into v_row;
  return v_row;
end $$;

-- ---------------------------------------------------------------- public: request an invitation
-- Always returns the same result, so it does not reveal whether an email is already a member or has
-- a request open. Spam is bounded by a global hourly cap.
create or replace function public.request_invitation(p_full_name text, p_email text, p_about text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'name_invalid'; end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalid'; end if;
  if char_length(coalesce(p_about, '')) > 1000 then raise exception 'about_too_long'; end if;
  if (select count(*) from public.invitation_requests where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then return; end if;
  insert into public.invitation_requests (full_name, email, about)
  values (v_name, v_email, btrim(coalesce(p_about, '')))
  on conflict (lower(email)) where status = 'pending' do nothing;
end $$;

-- ---------------------------------------------------------------- public: check a code before sign-up
-- Reports only whether the code can be used. An email lock is checked again at sign-up.
create or replace function public.check_invitation(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.invitations
     where code = upper(btrim(coalesce(p_code, ''))) and used_at is null and revoked_at is null and expires_at > now())
$$;

-- ---------------------------------------------------------------- admin
create or replace function public.admin_create_invitation(p_email text default null, p_note text default '', p_days integer default 14)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.invitations;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  if p_email is not null and btrim(p_email) <> '' and lower(btrim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email_invalid';
  end if;
  v_row := private.issue_invitation(p_email, p_note, p_days);
  return jsonb_build_object('id', v_row.id, 'code', v_row.code, 'expires_at', v_row.expires_at);
end $$;

create or replace function public.admin_review_invitation_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.invitation_requests;
  v_inv public.invitations;
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  select * into v_req from public.invitation_requests where id = p_request_id for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_req.status <> 'pending' then raise exception 'already_reviewed'; end if;

  if p_approve then
    v_inv := private.issue_invitation(v_req.email, 'Request from ' || v_req.full_name, 14);
    update public.invitation_requests
       set status = 'invited', invitation_id = v_inv.id, review_note = nullif(btrim(coalesce(p_note, '')), ''),
           reviewed_by = auth.uid(), reviewed_at = now()
     where id = v_req.id;
    return jsonb_build_object('outcome', 'invited', 'code', v_inv.code, 'email', v_req.email, 'expires_at', v_inv.expires_at);
  end if;

  update public.invitation_requests
     set status = 'declined', review_note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now()
   where id = v_req.id;
  return jsonb_build_object('outcome', 'declined');
end $$;

create or replace function public.admin_revoke_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden'; end if;
  update public.invitations set revoked_at = now()
   where id = p_invitation_id and used_at is null and revoked_at is null;
  if not found then raise exception 'invitation_not_open'; end if;
end $$;

-- ---------------------------------------------------------------- enforce at sign-up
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
  return new;
end $$;

-- ---------------------------------------------------------------- grants and RLS
alter table public.invitations enable row level security;
alter table public.invitation_requests enable row level security;

grant select on public.invitations, public.invitation_requests to authenticated;
create policy invitations_admin_read on public.invitations for select to authenticated using (private.is_admin());
create policy invitation_requests_admin_read on public.invitation_requests for select to authenticated using (private.is_admin());

revoke all on function public.request_invitation(text, text, text) from public;
revoke all on function public.check_invitation(text) from public;
revoke all on function public.admin_create_invitation(text, text, integer) from public, anon;
revoke all on function public.admin_review_invitation_request(uuid, boolean, text) from public, anon;
revoke all on function public.admin_revoke_invitation(uuid) from public, anon;
grant execute on function public.request_invitation(text, text, text) to anon, authenticated;
grant execute on function public.check_invitation(text) to anon, authenticated;
grant execute on function public.admin_create_invitation(text, text, integer) to authenticated;
grant execute on function public.admin_review_invitation_request(uuid, boolean, text) to authenticated;
grant execute on function public.admin_revoke_invitation(uuid) to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.payment_code(uuid) to authenticated;
