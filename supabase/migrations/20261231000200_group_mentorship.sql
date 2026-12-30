-- Group mentorship: live sessions for several members (owner decision 2026-12-30, ADR 0016).
--
-- * Staff open sessions with their own price, start, end and number of seats. Members reserve a seat, or
--   ask for a topic and time. A seat is held while the member pays by bank transfer; an admin approves the
--   transfer in the same payment queue as every other order (admin_review_payment -> private.grant_order).
-- * The meeting link lives in its own table that no member can read. public.mentorship_link() returns it to
--   a member with a confirmed seat, from 15 minutes before the start until the end, and to nobody else.
-- * A paid seat can be moved. If staff cancel a session, the payment stays as a credit for another one.
-- * The feature is off for members until an admin sets mentorship_for_members to On. People who already
--   hold a seat keep their bookings and their link when it is switched off again.
--
-- Error codes raised here are translated in apps/web/src/features/mentorship/errors.ts.

create table public.mentorship_sessions (
  id            uuid primary key default gen_random_uuid(),
  topic         text not null check (char_length(btrim(topic)) between 3 and 80),
  description   text not null default '' check (char_length(description) <= 1000),
  price_minor   integer not null check (price_minor between 1 and 100000000),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  seats         integer not null check (seats between 1 and 500),
  status        text not null default 'open' check (status in ('open', 'cancelled')),
  cancel_reason text,
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '8 hours'),
  -- One mentor: open sessions never overlap. One may start exactly when another ends.
  constraint mentorship_sessions_no_overlap exclude using gist (tstzrange(starts_at, ends_at) with &&) where (status = 'open')
);
create index mentorship_sessions_start_idx on public.mentorship_sessions (starts_at, id);

create table public.mentorship_links (
  session_id  uuid primary key references public.mentorship_sessions (id) on delete cascade,
  meeting_url text not null check (char_length(meeting_url) <= 500
    and meeting_url ~ '^https://(meet\.google\.com|([a-z0-9-]+\.)?zoom\.(us|com))/[^[:space:]]+$'),
  updated_at  timestamptz not null default now()
);

create table public.mentorship_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  topic          text not null check (char_length(btrim(topic)) between 3 and 80),
  starts_at      timestamptz not null,
  note           text not null default '' check (char_length(note) <= 500),
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  session_id     uuid references public.mentorship_sessions (id),
  decline_reason text,
  decided_by     uuid references auth.users (id),
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index mentorship_requests_one_pending_uidx on public.mentorship_requests (user_id) where status = 'pending';
create index mentorship_requests_user_idx on public.mentorship_requests (user_id, created_at desc);
create index mentorship_requests_queue_idx on public.mentorship_requests (created_at, id) where status = 'pending';
create index mentorship_requests_session_idx on public.mentorship_requests (session_id);

-- held: waiting for payment or review. confirmed: paid. credit: paid, session cancelled, choose another.
-- released: not paid in time or given up. refunded: the payment was refunded.
create table public.mentorship_bookings (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.mentorship_sessions (id) on delete restrict,
  user_id    uuid not null references auth.users (id) on delete restrict,
  order_id   uuid not null unique references public.orders (id) on delete restrict,
  status     text not null default 'held' check (status in ('held', 'confirmed', 'credit', 'released', 'refunded')),
  moves      integer not null default 0 check (moves >= 0),
  free_move  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index mentorship_bookings_one_seat_uidx on public.mentorship_bookings (session_id, user_id) where status in ('held', 'confirmed');
create index mentorship_bookings_user_idx on public.mentorship_bookings (user_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['mentorship_sessions', 'mentorship_requests', 'mentorship_bookings'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- settings
insert into public.settings (key, value, description) values
  ('mentorship_for_members', 'false', 'When on, members can see group mentorship sessions, reserve seats and ask for a session. People who already paid keep their seat when this is off.'),
  ('mentorship_hold_hours', '12', 'Hours a reserved mentorship seat is kept while the member pays (1 to 72).')
on conflict (key) do nothing;
alter table public.settings add constraint settings_mentorship_values check (case key
  when 'mentorship_for_members' then jsonb_typeof(value) = 'boolean'
  when 'mentorship_hold_hours' then case when jsonb_typeof(value) = 'number'
    then (value #>> '{}')::numeric between 1 and 72 and (value #>> '{}')::numeric = trunc((value #>> '{}')::numeric) else false end
  else true end);

-- ---------------------------------------------------------------- helpers
create function private.can_use_mentorship(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.setting_bool('mentorship_for_members', false) and private.is_active_user(p_uid)
$$;

-- Seats in use. A held seat stops counting when its time to pay is over, unless proof is under review.
create function private.mentorship_seats_taken(p_session_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
    from public.mentorship_bookings b join public.orders o on o.id = b.order_id
   where b.session_id = p_session_id
     and (b.status = 'confirmed' or (b.status = 'held' and o.status = 'pending'
          and (o.expires_at > now() or exists (select 1 from public.payment_submissions s where s.order_id = o.id and s.status = 'submitted'))))
$$;

-- An unpaid order that closes gives its seat back, whichever way it closed.
create function private.release_mentorship_seat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelled', 'expired', 'failed') and old.status is distinct from new.status then
    update public.mentorship_bookings set status = 'released' where order_id = new.id and status = 'held';
  end if;
  return new;
end $$;
create trigger release_mentorship_seat after update of status on public.orders
  for each row execute function private.release_mentorship_seat();

-- Proof can be sent only while the seat is really held; the session lock keeps this true during a race.
create function private.guard_mentorship_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_booking public.mentorship_bookings;
begin
  select * into v_booking from public.mentorship_bookings where order_id = new.order_id;
  if not found then return new; end if;
  perform 1 from public.mentorship_sessions where id = v_booking.session_id and status = 'open' for update;
  if not found or v_booking.status <> 'held'
     or not exists (select 1 from public.orders where id = new.order_id and expires_at > now()) then
    raise exception 'seat_hold_expired';
  end if;
  return new;
end $$;
create trigger guard_mentorship_proof before insert on public.payment_submissions
  for each row execute function private.guard_mentorship_proof();

-- After "not received", the member gets time to send new proof (never past the start).
create function private.extend_mentorship_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'rejected' and old.status = 'submitted' then
    update public.orders o
       set expires_at = greatest(o.expires_at, least(m.starts_at, now() + make_interval(hours => private.setting_int('mentorship_hold_hours', 12))))
      from public.mentorship_bookings b join public.mentorship_sessions m on m.id = b.session_id
     where o.id = new.order_id and b.order_id = o.id and o.status = 'pending';
  end if;
  return new;
end $$;
create trigger extend_mentorship_hold after update of status on public.payment_submissions
  for each row execute function private.extend_mentorship_hold();

-- Locks an open, future session and makes sure it has a free seat that this person does not already hold.
create function private.claim_mentorship_seat(p_uid uuid, p_session_id uuid) returns public.mentorship_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.mentorship_sessions;
begin
  select * into v_session from public.mentorship_sessions where id = p_session_id for update;
  if not found or v_session.status <> 'open' or v_session.starts_at <= now() then raise exception 'session_unavailable'; end if;
  update public.orders o set status = 'expired'
    from public.mentorship_bookings b
   where b.order_id = o.id and b.session_id = p_session_id and b.status = 'held' and o.status = 'pending' and o.expires_at <= now()
     and not exists (select 1 from public.payment_submissions s where s.order_id = o.id and s.status = 'submitted');
  if exists (select 1 from public.mentorship_bookings where session_id = p_session_id and user_id = p_uid and status in ('held', 'confirmed')) then
    raise exception 'already_booked';
  end if;
  if private.mentorship_seats_taken(p_session_id) >= v_session.seats then raise exception 'session_full'; end if;
  return v_session;
end $$;

-- Holds a seat with a bank-transfer order at the session's current price. Promotions do not apply.
create function private.hold_mentorship_seat(p_uid uuid, p_session_id uuid, p_hours integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.mentorship_sessions := private.claim_mentorship_seat(p_uid, p_session_id);
  v_order   uuid;
begin
  insert into public.orders (user_id, subtotal_minor, discount_minor, total_minor, provider, expires_at)
  values (p_uid, v_session.price_minor, 0, v_session.price_minor, 'manual', least(v_session.starts_at, now() + make_interval(hours => p_hours)))
  returning id into v_order;
  insert into public.order_items (order_id, product_kind, product_id, title_snapshot, unit_price_minor)
  values (v_order, 'mentorship', p_session_id,
          'Group mentorship: ' || v_session.topic || ', ' || to_char(v_session.starts_at at time zone 'Asia/Manila', 'Mon FMDD, YYYY FMHH12:MI AM'),
          v_session.price_minor);
  insert into public.mentorship_bookings (session_id, user_id, order_id) values (p_session_id, p_uid, v_order);
  return v_order;
end $$;

-- ---------------------------------------------------------------- payment hooks (same bodies plus mentorship)
create or replace function private.grant_order(p_order public.orders) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_item public.order_items;
  v_start timestamptz;
begin
  for v_item in select * from public.order_items where order_id = p_order.id loop
    if v_item.product_kind = 'course' then
      insert into public.entitlements (user_id, course_id, source_order_id)
      values (p_order.user_id, v_item.product_id, p_order.id)
      on conflict (source_order_id, course_id) where source_order_id is not null do nothing;
    elsif v_item.product_kind = 'mentorship' then
      -- Approved after the session ended: the payment is kept as a credit, not lost.
      update public.mentorship_bookings b
         set status = case when m.status = 'open' and m.ends_at > now() then 'confirmed' else 'credit' end
        from public.mentorship_sessions m
       where b.order_id = p_order.id and m.id = b.session_id and b.status = 'held';
    else
      -- Renewal: a new period starts when the user's current period for this plan ends (no lost days).
      select greatest(now(), coalesce(max(ends_at), now())) into v_start
        from public.memberships
       where user_id = p_order.user_id and plan_id = v_item.product_id and revoked_at is null;
      insert into public.memberships (user_id, plan_id, starts_at, ends_at, order_id)
      values (p_order.user_id, v_item.product_id, v_start,
              v_start + make_interval(days => coalesce(v_item.duration_days, 30)), p_order.id)
      on conflict (order_id) do nothing;
    end if;
  end loop;

  update public.promotion_redemptions set state = 'committed' where order_id = p_order.id;
  insert into public.notifications (user_id, type, payload)
  values (p_order.user_id, 'order_paid', jsonb_build_object('order_id', p_order.id));
end $$;

create or replace function private.revoke_order(p_order_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.entitlements set revoked_at = now(), revoke_reason = p_reason
   where source_order_id = p_order_id and revoked_at is null;
  update public.memberships set revoked_at = now(), revoke_reason = p_reason
   where order_id = p_order_id and revoked_at is null;
  update public.mentorship_bookings set status = 'refunded'
   where order_id = p_order_id and status in ('held', 'confirmed', 'credit');
  update public.promotion_redemptions set state = 'released' where order_id = p_order_id;
end $$;

-- ---------------------------------------------------------------- member
-- True when the menu item should show: the feature is on, or this person already has a seat or a credit.
create function public.mentorship_available() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_use_mentorship(auth.uid())
      or (private.is_active_user(auth.uid())
          and exists (select 1 from public.mentorship_bookings where user_id = auth.uid() and status in ('held', 'confirmed', 'credit')))
$$;

-- Upcoming sessions with the seats left. Members never see who else booked.
create function public.list_mentorship_sessions(p_offset integer default 0, p_limit integer default 10)
returns table (id uuid, topic text, description text, price_minor integer, starts_at timestamptz, ends_at timestamptz, seats_left integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.can_use_mentorship(auth.uid())
          or (private.is_active_user(auth.uid())
              and exists (select 1 from public.mentorship_bookings b where b.user_id = auth.uid() and b.status in ('confirmed', 'credit')))) then
    return;
  end if;
  return query
    select s.id, s.topic, s.description, s.price_minor, s.starts_at, s.ends_at,
           greatest(0, s.seats - private.mentorship_seats_taken(s.id))
      from public.mentorship_sessions s
     where s.status = 'open' and s.starts_at > now()
     order by s.starts_at, s.id
     offset greatest(0, p_offset) limit least(greatest(1, p_limit), 51);
end $$;

create function public.book_mentorship(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if not private.is_active_user(v_uid) then raise exception 'account_inactive'; end if;
  if not private.can_use_mentorship(v_uid) then raise exception 'mentorship_off'; end if;
  -- One booking at a time per person, so parallel requests cannot hold several seats.
  perform pg_advisory_xact_lock(hashtextextended('mentorship:' || v_uid::text, 0));
  if exists (select 1 from public.mentorship_bookings where user_id = v_uid and status = 'credit') then raise exception 'credit_available'; end if;
  if exists (select 1 from public.mentorship_bookings b join public.orders o on o.id = b.order_id
              where b.user_id = v_uid and b.status = 'held' and b.session_id <> p_session_id and o.status = 'pending'
                and (o.expires_at > now() or exists (select 1 from public.payment_submissions s where s.order_id = o.id and s.status = 'submitted'))) then
    raise exception 'booking_in_progress';
  end if;
  if not public.register_checkout_attempt(v_uid, 10, 10) then raise exception 'rate_limited'; end if;
  return private.hold_mentorship_seat(v_uid, p_session_id, private.setting_int('mentorship_hold_hours', 12));
end $$;

create function public.release_mentorship_booking(p_booking_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
begin
  select order_id into v_order from public.mentorship_bookings where id = p_booking_id and user_id = auth.uid() and status = 'held';
  if not found then raise exception 'booking_not_found'; end if;
  -- guard_order_under_review refuses this while proof is being checked.
  update public.orders set status = 'cancelled' where id = v_order and status = 'pending';
end $$;

-- A paid member changes session. Once for free, up to 24 hours before, at the same or a lower price.
-- After a cancellation (credit) any session is allowed; after a time change the once and 24-hour rules do not apply.
create function public.move_mentorship_booking(p_booking_id uuid, p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_booking public.mentorship_bookings;
  v_target  public.mentorship_sessions;
  v_start   timestamptz;
begin
  if not private.is_active_user(v_uid) then raise exception 'account_inactive'; end if;
  select * into v_booking from public.mentorship_bookings where id = p_booking_id and user_id = v_uid for update;
  if not found or v_booking.status not in ('confirmed', 'credit') then raise exception 'booking_not_found'; end if;

  v_target := private.claim_mentorship_seat(v_uid, p_session_id);
  if v_booking.status = 'confirmed' then
    select starts_at into v_start from public.mentorship_sessions where id = v_booking.session_id;
    if v_start <= now() then raise exception 'move_too_late'; end if;
    if not v_booking.free_move then
      if v_booking.moves > 0 then raise exception 'move_used'; end if;
      if v_start < now() + interval '24 hours' then raise exception 'move_too_late'; end if;
    end if;
    if v_target.price_minor > (select total_minor from public.orders where id = v_booking.order_id) then raise exception 'move_costs_more'; end if;
  end if;

  update public.mentorship_bookings
     set session_id = p_session_id, status = 'confirmed', free_move = false,
         moves = moves + case when v_booking.status = 'confirmed' and not v_booking.free_move then 1 else 0 end
   where id = p_booking_id;
end $$;

create function public.request_mentorship(p_topic text, p_starts_at timestamptz, p_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if not private.is_active_user(v_uid) then raise exception 'account_inactive'; end if;
  if not private.can_use_mentorship(v_uid) then raise exception 'mentorship_off'; end if;
  if char_length(btrim(coalesce(p_topic, ''))) not between 3 and 80 then raise exception 'topic_invalid'; end if;
  if char_length(btrim(coalesce(p_note, ''))) > 500 then raise exception 'note_too_long'; end if;
  if p_starts_at is null or p_starts_at <= now() or p_starts_at > now() + interval '90 days' then raise exception 'request_time_invalid'; end if;
  if (select count(*) from public.mentorship_requests where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_requests';
  end if;
  begin
    insert into public.mentorship_requests (user_id, topic, starts_at, note)
    values (v_uid, btrim(p_topic), p_starts_at, btrim(coalesce(p_note, ''))) returning id into v_id;
  exception when unique_violation then raise exception 'request_pending';
  end;
  return v_id;
end $$;

create function public.withdraw_mentorship_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.mentorship_requests set status = 'withdrawn', decided_at = now()
   where id = p_request_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'request_not_found'; end if;
end $$;

-- The only way a member gets the link.
create function public.mentorship_link(p_session_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_session public.mentorship_sessions;
  v_url     text;
begin
  if not private.is_active_user(auth.uid()) then raise exception 'account_inactive'; end if;
  if not exists (select 1 from public.mentorship_bookings where session_id = p_session_id and user_id = auth.uid() and status = 'confirmed') then
    raise exception 'booking_not_found';
  end if;
  select * into v_session from public.mentorship_sessions where id = p_session_id;
  if v_session.status <> 'open' or now() < v_session.starts_at - interval '15 minutes' or now() > v_session.ends_at then
    raise exception 'link_closed';
  end if;
  select meeting_url into v_url from public.mentorship_links where session_id = p_session_id;
  if not found then raise exception 'link_missing'; end if;
  return v_url;
end $$;

-- ---------------------------------------------------------------- staff
create function public.admin_mentorship_sessions(p_past boolean default false, p_offset integer default 0, p_limit integer default 10)
returns table (id uuid, topic text, description text, price_minor integer, starts_at timestamptz, ends_at timestamptz, seats integer,
               status text, cancel_reason text, meeting_url text, seats_taken integer, paid integer, to_check integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select s.id, s.topic, s.description, s.price_minor, s.starts_at, s.ends_at, s.seats, s.status, s.cancel_reason, l.meeting_url,
           private.mentorship_seats_taken(s.id),
           (select count(*)::integer from public.mentorship_bookings b where b.session_id = s.id and b.status = 'confirmed'),
           (select count(*)::integer from public.mentorship_bookings b join public.payment_submissions p on p.order_id = b.order_id
             where b.session_id = s.id and p.status = 'submitted')
      from public.mentorship_sessions s left join public.mentorship_links l on l.session_id = s.id
     where case when p_past then s.status = 'cancelled' or s.ends_at <= now() else s.status = 'open' and s.ends_at > now() end
     order by case when p_past then s.starts_at end desc, s.starts_at, s.id
     offset greatest(0, p_offset) limit least(greatest(1, p_limit), 51);
end $$;

-- Opens a session (p_id null) or changes one. p_request_id turns a member's request into this session and
-- keeps the first seat for that member: their credit is used if they have one, otherwise they pay.
create function public.admin_save_mentorship_session(
  p_id uuid, p_topic text, p_description text, p_price_minor integer, p_starts_at timestamptz, p_ends_at timestamptz,
  p_seats integer, p_meeting_url text, p_request_id uuid, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old     public.mentorship_sessions;
  v_request public.mentorship_requests;
  v_url     text := nullif(btrim(coalesce(p_meeting_url, '')), '');
  v_id      uuid := p_id;
  v_credit  uuid;
  v_order   uuid;
begin
  perform private.require_admin(p_reason);
  if char_length(btrim(coalesce(p_topic, ''))) not between 3 and 80 then raise exception 'topic_invalid'; end if;
  if char_length(btrim(coalesce(p_description, ''))) > 1000 then raise exception 'description_too_long'; end if;
  if p_price_minor is null or p_price_minor < private.setting_int('checkout_min_total_minor', 2000) or p_price_minor > 100000000 then
    raise exception 'price_invalid';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at > p_starts_at + interval '8 hours' then
    raise exception 'session_time_invalid';
  end if;
  if p_seats is null or p_seats not between 1 and 500 then raise exception 'seats_invalid'; end if;

  if p_id is null then
    if p_starts_at <= now() then raise exception 'session_in_past'; end if;
    if p_request_id is not null then
      select * into v_request from public.mentorship_requests where id = p_request_id for update;
      if not found or v_request.status <> 'pending' then raise exception 'request_not_found'; end if;
      if not private.is_active_user(v_request.user_id) then raise exception 'requester_inactive'; end if;
    end if;
  else
    select * into v_old from public.mentorship_sessions where id = p_id for update;
    if not found or v_old.status <> 'open' or v_old.ends_at <= now() then raise exception 'session_closed'; end if;
    if p_starts_at <> v_old.starts_at and (p_starts_at <= now() or v_old.starts_at <= now()) then raise exception 'session_in_past'; end if;
    if p_ends_at <= now() then raise exception 'session_in_past'; end if;
    if p_seats < private.mentorship_seats_taken(p_id) then raise exception 'seats_below_taken'; end if;
  end if;

  begin
    if p_id is null then
      insert into public.mentorship_sessions (topic, description, price_minor, starts_at, ends_at, seats, created_by)
      values (btrim(p_topic), btrim(coalesce(p_description, '')), p_price_minor, p_starts_at, p_ends_at, p_seats, auth.uid())
      returning id into v_id;
    else
      update public.mentorship_sessions
         set topic = btrim(p_topic), description = btrim(coalesce(p_description, '')), price_minor = p_price_minor,
             starts_at = p_starts_at, ends_at = p_ends_at, seats = p_seats
       where id = p_id;
    end if;
  exception when exclusion_violation then raise exception 'session_overlap';
  end;

  if v_url is distinct from (select meeting_url from public.mentorship_links where session_id = v_id) then
    if v_url is null then
      delete from public.mentorship_links where session_id = v_id;
    else
      begin
        insert into public.mentorship_links (session_id, meeting_url) values (v_id, v_url)
        on conflict (session_id) do update set meeting_url = excluded.meeting_url, updated_at = now();
      exception when check_violation then raise exception 'link_invalid';
      end;
    end if;
    -- The change is audited, the link itself is not written to the log.
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
    values (auth.uid(), case when v_url is null then 'link_removed' else 'link_set' end, 'mentorship_sessions', v_id::text, '{}'::jsonb, btrim(p_reason));
  end if;

  if p_id is not null and (p_starts_at, p_ends_at) is distinct from (v_old.starts_at, v_old.ends_at) then
    update public.mentorship_bookings set free_move = true where session_id = p_id and status = 'confirmed';
    update public.orders o set expires_at = least(o.expires_at, p_starts_at)
      from public.mentorship_bookings b where b.order_id = o.id and b.session_id = p_id and b.status = 'held' and o.status = 'pending';
    insert into public.notifications (user_id, type, payload)
    select user_id, 'mentorship_changed', jsonb_build_object('session_id', p_id)
      from public.mentorship_bookings where session_id = p_id and status in ('held', 'confirmed');
  end if;

  if v_request.id is not null then
    select id into v_credit from public.mentorship_bookings where user_id = v_request.user_id and status = 'credit' order by created_at limit 1 for update;
    if found then
      update public.mentorship_bookings set session_id = v_id, status = 'confirmed', free_move = false where id = v_credit;
    else
      -- Two days to pay: the member asked some time ago and may not be looking at the app now.
      v_order := private.hold_mentorship_seat(v_request.user_id, v_id, 48);
    end if;
    update public.mentorship_requests set status = 'accepted', session_id = v_id, decided_by = auth.uid(), decided_at = now() where id = v_request.id;
    insert into public.notifications (user_id, type, payload)
    values (v_request.user_id, 'mentorship_accepted', jsonb_strip_nulls(jsonb_build_object('session_id', v_id, 'order_id', v_order)));
  end if;
  return v_id;
end $$;

create function public.admin_decline_mentorship_request(p_request_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  perform private.require_admin(p_reason);
  if char_length(p_reason) > 500 then raise exception 'note_too_long'; end if;
  update public.mentorship_requests set status = 'declined', decline_reason = btrim(p_reason), decided_by = auth.uid(), decided_at = now()
   where id = p_request_id and status = 'pending' returning user_id into v_user;
  if not found then raise exception 'request_not_found'; end if;
  insert into public.notifications (user_id, type, payload) values (v_user, 'mentorship_declined', jsonb_build_object('request_id', p_request_id));
end $$;

-- Paid members keep their payment as a credit; unpaid seats are released.
create function public.admin_cancel_mentorship_session(p_session_id uuid, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.mentorship_sessions;
  v_paid    integer;
begin
  perform private.require_admin(p_reason);
  if char_length(p_reason) > 500 then raise exception 'note_too_long'; end if;
  select * into v_session from public.mentorship_sessions where id = p_session_id for update;
  if not found or v_session.status <> 'open' or v_session.ends_at <= now() then raise exception 'session_closed'; end if;
  if exists (select 1 from public.mentorship_bookings b join public.payment_submissions s on s.order_id = b.order_id
              where b.session_id = p_session_id and s.status = 'submitted') then
    raise exception 'payments_waiting';
  end if;
  insert into public.notifications (user_id, type, payload)
  select user_id, 'mentorship_cancelled', jsonb_build_object('session_id', p_session_id)
    from public.mentorship_bookings where session_id = p_session_id and status in ('held', 'confirmed');
  update public.orders o set status = 'cancelled'
    from public.mentorship_bookings b where b.order_id = o.id and b.session_id = p_session_id and b.status = 'held' and o.status = 'pending';
  update public.mentorship_bookings set status = 'credit', free_move = false where session_id = p_session_id and status = 'confirmed';
  get diagnostics v_paid = row_count;
  update public.mentorship_sessions set status = 'cancelled', cancel_reason = btrim(p_reason) where id = p_session_id;
  return v_paid;
end $$;

-- ---------------------------------------------------------------- RLS and grants (all writes go through the RPCs)
alter table public.mentorship_sessions enable row level security;
alter table public.mentorship_links enable row level security;
alter table public.mentorship_requests enable row level security;
alter table public.mentorship_bookings enable row level security;
revoke all on public.mentorship_sessions, public.mentorship_links, public.mentorship_requests, public.mentorship_bookings from public, anon, authenticated;
grant select on public.mentorship_sessions, public.mentorship_links, public.mentorship_requests, public.mentorship_bookings to authenticated;

create policy mentorship_sessions_read on public.mentorship_sessions for select to authenticated
  using ((select private.is_admin())
         or (status = 'open' and (select private.can_use_mentorship(auth.uid())))
         or exists (select 1 from public.mentorship_bookings b where b.session_id = mentorship_sessions.id and b.user_id = auth.uid()));
create policy mentorship_links_admin_read on public.mentorship_links for select to authenticated
  using ((select private.is_admin()));
create policy mentorship_requests_read on public.mentorship_requests for select to authenticated
  using (user_id = auth.uid() or (select private.is_admin()));
create policy mentorship_bookings_read on public.mentorship_bookings for select to authenticated
  using (user_id = auth.uid() or (select private.is_admin()));

revoke all on function
  private.can_use_mentorship(uuid), private.mentorship_seats_taken(uuid), private.release_mentorship_seat(), private.guard_mentorship_proof(),
  private.extend_mentorship_hold(), private.claim_mentorship_seat(uuid, uuid), private.hold_mentorship_seat(uuid, uuid, integer)
  from public;
grant execute on function private.can_use_mentorship(uuid) to authenticated;

revoke all on function
  public.mentorship_available(), public.list_mentorship_sessions(integer, integer), public.book_mentorship(uuid),
  public.release_mentorship_booking(uuid), public.move_mentorship_booking(uuid, uuid), public.request_mentorship(text, timestamptz, text),
  public.withdraw_mentorship_request(uuid), public.mentorship_link(uuid), public.admin_mentorship_sessions(boolean, integer, integer),
  public.admin_save_mentorship_session(uuid, text, text, integer, timestamptz, timestamptz, integer, text, uuid, text),
  public.admin_decline_mentorship_request(uuid, text), public.admin_cancel_mentorship_session(uuid, text)
  from public, anon;
grant execute on function
  public.mentorship_available(), public.list_mentorship_sessions(integer, integer), public.book_mentorship(uuid),
  public.release_mentorship_booking(uuid), public.move_mentorship_booking(uuid, uuid), public.request_mentorship(text, timestamptz, text),
  public.withdraw_mentorship_request(uuid), public.mentorship_link(uuid), public.admin_mentorship_sessions(boolean, integer, integer),
  public.admin_save_mentorship_session(uuid, text, text, integer, timestamptz, timestamptz, integer, text, uuid, text),
  public.admin_decline_mentorship_request(uuid, text), public.admin_cancel_mentorship_session(uuid, text)
  to authenticated;
