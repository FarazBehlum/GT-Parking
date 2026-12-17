-- Hosted sign-in only. Keep staff access and existing grants intact.
create or replace function gt_internal.employee_session(action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := auth.uid();
  session_key uuid := (auth.jwt()->>'session_id')::uuid;
  access_role text;
  issued timestamptz;
  assurance text;
  entry gt_internal.employee_sessions;
begin
  select role into access_role from public.employees where id=actor_id;
  select created_at, aal::text into issued, assurance from auth.sessions
    where id=session_key and user_id=actor_id and (not_after is null or not_after>now());
  if issued is null or issued<=now()-interval '12 hours'
    or access_role is null or access_role not in ('staff','manager','admin') then
    raise exception 'Session expired or employee not approved';
  end if;
  if access_role in ('admin','manager') and (auth.jwt()->>'aal' is distinct from 'aal2' or assurance is distinct from 'aal2') then
    if action='status' then return '{"mfa":true}'::jsonb; end if;
    raise exception 'Authenticator verification required';
  end if;
  if action='status' then return '{"mfa":false}'::jsonb; end if;
  if action='start' and issued>now()-interval '15 minutes' then
    insert into gt_internal.employee_sessions(sid,actor) values(session_key,actor_id)
      on conflict do nothing;
  end if;
  select * into entry from gt_internal.employee_sessions where sid=session_key and actor=actor_id;
  if not found or entry.locked or entry.touched<=now()-interval '15 minutes' then
    raise exception 'Session expired. Sign in again.';
  end if;
  if action in ('touch','lock') then
    update gt_internal.employee_sessions set touched=greatest(touched,now()),locked=(action='lock')
      where sid=session_key and not locked and touched>now()-interval '15 minutes';
    if not found then raise exception 'Session expired'; end if;
  elsif action not in ('start','check') or action is null then raise exception 'Invalid session action';
  end if;
  return jsonb_build_object('expires',issued+interval '12 hours');
end $$;
