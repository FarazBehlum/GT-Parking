-- Let staff agree a custom amount per day. A request may add dailyRate to the
-- standard daily plan; without it the rate stays $30, so open pages and online
-- bookings are unaffected. Existing stays, quotes and receipts are unchanged.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  decl text := 'prior_arrival timestamptz;';
  collect_start text := 'if op=''collect'' then';
  unit text := 'case plan when ''credit'' then 31 else 30 end';
  group_reserve text := '''ratePlan'',plan,''price'',p->>''price'',''notes'',p->>''notes''));';
begin
  -- The local demo replays this migration when reopening an existing database.
  if strpos(body,'custom_rate')>0 then return; end if;
  if array_length(string_to_array(body,decl),1) is distinct from 2
     or array_length(string_to_array(body,collect_start),1) is distinct from 2
     or array_length(string_to_array(body,group_reserve),1) is distinct from 2
     -- New stays, rate changes and backdated check-ins each quote a rate.
     or array_length(string_to_array(body,unit),1) is distinct from 4 then
    raise exception 'Review daily pricing before migrating';
  end if;
  body := replace(body,decl,decl || '
custom_rate numeric;');
  body := replace(body,collect_start,$new$
if p ? 'dailyRate' then
  custom_rate := (p->>'dailyRate')::numeric;
  if op not in ('reserve','walk','price','priorWalk','groupReserve','details')
     or plan is distinct from 'standard' or custom_rate is null
     or custom_rate<=0 or custom_rate in ('NaN'::numeric,'Infinity'::numeric)
     or custom_rate<>round(custom_rate,2) then
    raise exception 'Enter a positive daily rate in dollars and cents.';
  end if;
end if;
$new$ || collect_start);
  body := replace(body,unit,'case plan when ''credit'' then 31 else coalesce(custom_rate,30) end');
  execute replace(body,group_reserve,$new$'ratePlan',plan,'price',p->>'price','notes',p->>'notes')
      || case when custom_rate is null then '{}'::jsonb else jsonb_build_object('dailyRate',custom_rate) end);$new$);
end
$migration$;
