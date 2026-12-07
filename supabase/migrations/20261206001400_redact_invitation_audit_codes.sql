-- Keep invitation events and change metadata without recording a redeemable code.
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb;
begin
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}'::jsonb)
      into v_changes
      from jsonb_each(v_new) n
     where n.key not in ('updated_at') and (v_old -> n.key) is distinct from n.value;
    if v_changes = '{}'::jsonb then
      return new;
    end if;
  else
    v_changes := coalesce(v_new, v_old) - 'updated_at';
  end if;

  if tg_table_schema = 'public' and tg_table_name = 'invitations' and v_changes ? 'code' then
    v_changes := jsonb_set(v_changes, '{code}', to_jsonb('[redacted]'::text));
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, changes, reason)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'key', concat_ws(':', v_row ->> 'user_id', v_row ->> 'role', v_row ->> 'plan_id', v_row ->> 'course_id')),
          v_changes,
          nullif(current_setting('drienova.audit_reason', true), ''));
  return coalesce(new, old);
end $$;
