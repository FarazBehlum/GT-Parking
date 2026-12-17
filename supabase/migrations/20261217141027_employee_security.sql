-- Hosted Supabase only. Existing employees and business rows are untouched.
create table gt_internal.employee_sessions (
  sid uuid primary key, actor uuid not null, started timestamptz not null default now(),
  touched timestamptz not null default now(), locked boolean not null default false
);
alter table gt_internal.employee_sessions enable row level security;
revoke all on gt_internal.employee_sessions from public, anon, authenticated;

create function gt_internal.employee_session(action text) returns jsonb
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
  if access_role='admin' and (auth.jwt()->>'aal' is distinct from 'aal2' or assurance is distinct from 'aal2') then
    if action='status' then return '{"mfa":true}'::jsonb; end if;
    raise exception 'Administrator verification required';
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

create function public.employee_session(action text) returns jsonb
language sql security invoker set search_path='' as $$
  select gt_internal.employee_session(action)
$$;

create function gt_internal.dispatch(route text, op text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  field text;
  encoded text;
  bytes bytea;
begin
  perform gt_internal.employee_session('check');
  foreach field in array array['receipt','photo'] loop
    encoded := p->>field;
    if nullif(encoded,'') is not null and jsonb_typeof(p->field)='string' then
      if length(encoded) > (case when field='photo' then 350000 else 1333359 end)
        or encoded !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' then
        raise exception 'Invalid attachment';
      end if;
      bytes:=decode(substr(encoded,24),'base64');
      if substring(bytes from 1 for 3)<>decode('ffd8ff','hex')
        or substring(bytes from length(bytes)-1)<>decode('ffd9','hex') then
        raise exception 'Invalid JPEG';
      end if;
    end if;
  end loop;
  case route
    when 'parking' then
      if op='read' then return gt_internal.parking(op,p) ||
        jsonb_build_object('timeline',gt_internal.lot_timeline()); end if;
      return gt_internal.parking(op,p);
    when 'lot_performance' then return gt_internal.lot_performance(op,p);
    when 'team_activity' then return gt_internal.team_activity(op,p);
    when 'inspect_lot' then return gt_internal.inspect_lot(op,p);
    when 'lot_reports' then return gt_internal.lot_reports(op,p);
    else raise exception 'Invalid route';
  end case;
end $$;
revoke execute on function gt_internal.lot_timeline() from public, anon, authenticated;
revoke execute on function gt_internal.parking(text,jsonb) from public, anon, authenticated;
create or replace function public.parking(op text,p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path='' as $$
  select gt_internal.dispatch('parking',op,p)
$$;
revoke execute on function gt_internal.lot_performance(text,jsonb) from public, anon, authenticated;
create or replace function public.lot_performance(op text,p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path='' as $$
  select gt_internal.dispatch('lot_performance',op,p)
$$;
revoke execute on function gt_internal.team_activity(text,jsonb) from public, anon, authenticated;
create or replace function public.team_activity(op text,p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path='' as $$
  select gt_internal.dispatch('team_activity',op,p)
$$;
revoke execute on function gt_internal.inspect_lot(text,jsonb) from public, anon, authenticated;
create or replace function public.inspect_lot(op text,p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path='' as $$
  select gt_internal.dispatch('inspect_lot',op,p)
$$;
revoke execute on function gt_internal.lot_reports(text,jsonb) from public, anon, authenticated;
create or replace function public.lot_reports(op text,p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path='' as $$
  select gt_internal.dispatch('lot_reports',op,p)
$$;
revoke all on function gt_internal.dispatch(text,text,jsonb), gt_internal.employee_session(text),
  public.employee_session(text) from public, anon;
grant execute on function gt_internal.dispatch(text,text,jsonb), gt_internal.employee_session(text),
  public.employee_session(text) to authenticated;
