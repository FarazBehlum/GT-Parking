-- Apply before the updated service. Existing versions share a conservative
-- fallback bucket until switched. No existing booking rows are modified.
alter table gt_internal.online_bookings add column hold_network text;
create index online_pending_expiry on gt_internal.online_bookings(expires)
  where state='pending';

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure);
  start_op text := $old$if op='status' then$old$;
  choose text := 'select s.id into chosen from public.spaces s';
  cols text := 'insert into gt_internal.online_bookings(token,space,first_day,last_day,plan,cents,guest,actor)';
  vals text := 'values(key_id,chosen,from_day,to_day,plan_name,total,who,staff)';
  sweep text := $old$elsif op='expire' then$old$;
  anchor text;
begin
  foreach anchor in array array[start_op,choose,cols,vals,sweep,
    'perform id from public.spaces where id=1 for update'] loop
    if array_length(string_to_array(body,anchor),1) is distinct from 2 then
      raise exception 'Unexpected booking function. Review before applying';
    end if;
  end loop;
  body := replace(body,start_op,$new$if op='limited_hold' then
    if coalesce(p->>'network','') !~ '^[0-9a-f]{64}$' then
      raise exception 'Missing checkout network';
    end if;
    op:='hold';
  elsif op='hold' then
    p:=p||jsonb_build_object('network','legacy');
  end if;
  $new$||start_op);
  -- The existing lot lock serializes count and insert. Identical token
  -- retries already returned above this point, without extending expiry.
  body := replace(body,choose,$new$if op='hold' and exists (
      select 1 from gt_internal.online_bookings b
      where b.state='pending' and b.expires>now()
      having count(*)>=10 or count(*) filter(where b.hold_network=p->>'network')>=2
    ) then
      return jsonb_build_object('state','hold_limit');
    end if;
    $new$||choose);
  body := replace(body,cols,left(cols,-1)||',hold_network)');
  body := replace(body,vals,left(vals,-1)||$new$,p->>'network')$new$);
  body := replace(body,sweep,sweep||$new$
    update gt_internal.online_bookings set hold_network=null
      where hold_network is not null and (state<>'pending' or expires<=now());$new$);
  execute body;
end
$migration$;
