-- Admin member search also says whether the account has redeemed an invitation. Since 2026-12-19 accounts
-- are created first and enter their code afterwards (20261219002500); until then they can do nothing, so
-- staff need to see that instead of a plain "active". Changing the result columns needs drop and create.

drop function public.admin_find_user(text);

create function public.admin_find_user(p_query text)
returns table (id uuid, email text, display_name text, status public.account_status, invited boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select p.id, u.email::text, p.display_name, p.status, p.invited_at is not null
      from public.profiles p join auth.users u on u.id = p.id
     where char_length(btrim(p_query)) >= 3
       and (u.email ilike '%' || btrim(p_query) || '%' or p.display_name ilike '%' || btrim(p_query) || '%')
     order by p.created_at desc limit 20;
end $$;
revoke all on function public.admin_find_user(text) from public, anon;
grant execute on function public.admin_find_user(text) to authenticated;
