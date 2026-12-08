-- Replace RECIPIENT_EMAIL with the address the recipient is using to sign in.
-- This read-only query returns account and invitation status for that address.
with recipient as (
  select lower(btrim('RECIPIENT_EMAIL')) as email
)
select
  u.id is not null as account_exists,
  u.email_confirmed_at is not null as email_confirmed,
  u.last_sign_in_at is not null as has_signed_in_before,
  case when u.id is not null then coalesce((
    select string_agg(r.role::text, ', ' order by r.role::text)
    from public.user_roles r where r.user_id = u.id
  ), 'member') end as account_role,
  case
    when i.id is null then 'No matching invitation'
    when i.used_at is not null then 'Used'
    when i.revoked_at is not null then 'Revoked'
    when i.expires_at <= now() then 'Expired'
    when i.requires_password_setup then 'Awaiting activation'
    else 'Signup link open'
  end as latest_invitation_status,
  case when i.id is not null then coalesce(i.role::text, 'member') end as invitation_role
from recipient r
left join auth.users u on lower(u.email) = r.email
left join lateral (
  select i.* from public.invitations i
  where lower(i.email) = r.email or i.used_by = u.id
  order by i.created_at desc, i.id desc
  limit 1
) i on true;
