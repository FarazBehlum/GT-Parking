-- Reuse the locked walk-in, driver, availability and receipt paths. This
-- operation is atomic, including the original dates, invoices and payments.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  decl text := 'start_at timestamptz;';
  booking text := 'if op in (''reserve'',''walk'',''extend'',''move'') and last_day is not null then';
  snapshot text := 'if op in (''reserve'',''walk'',''price'',''reschedule'',''details'') and rid is not null then';
  anchor text;
begin
  if strpos(body,'priorWalk')>0 then return; end if;
  foreach anchor in array array[decl,booking,snapshot] loop
    if array_length(string_to_array(body,anchor),1) is distinct from 2 then
      raise exception 'Review the walk-in implementation before migrating';
    end if;
  end loop;
  body := replace(body,decl,decl || $new$
prior_arrival timestamptz;
$new$);
  body := replace(body,booking,$new$
if op='priorWalk' then
  if access_role is null or access_role not in ('admin','manager') then
    raise exception 'Admin or manager required for backdated check-in.';
  end if;
  if coalesce(p->>'actualArrival','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
    raise exception 'Enter the original check-in date and time.';
  end if;
  prior_arrival := (p->>'actualArrival')::timestamptz;
  if prior_arrival>=now() then raise exception 'Check-in must be in the past.'; end if;
  if reason is null or reason !~ '[^[:space:]]' or length(reason)>500 or p->>'confirmPrior' is distinct from 'yes' then
    raise exception 'Give a reason and confirm the backdated check-in.';
  end if;
  if rid is not null or first_day is not null or finish is not null or p ? 'waitId'
     or plan is null or plan not in ('standard','credit','monthly','fixed')
     or coalesce((p->>'price')::numeric,0)<=0 or (p->>'price')::numeric='NaN'::numeric
     or (p->>'price')::numeric<>(p->>'price')::numeric(12,2) then
    raise exception 'Review the backdated stay and price.';
  end if;
  if exists(select from rentals where state='closed' and coalesce(checked_out,departure)>prior_arrival
            and (space=sid or vehicle=vid)) then
    raise exception 'This overlaps a previous stay for the space or vehicle. Check the arrival and assignment.';
  end if;
  -- Create a walk-in at the quoted total, then apply its historical pricing
  -- below before the stay snapshot is logged. Fixed quotes have no rate plan.
  op:='walk';
  plan:=null;
end if;
$new$ || booking);
  body := replace(body,snapshot,$new$
if prior_arrival is not null then
  declare
    item jsonb;
    receipts jsonb:=coalesce(p->>'priorPayments','[]')::jsonb;
    received_day date;
    receipt_id int;
    quote numeric:=(p->>'price')::numeric;
    monthly_rate numeric:=(p->>'monthlyRate')::numeric;
  begin
    plan:=nullif(p->>'ratePlan','fixed');
    anchor_day:=(prior_arrival at time zone lot_zone)::date;
    periods:='[]'::jsonb;
    if plan='monthly' then
      if monthly_rate is null or monthly_rate<=0 or monthly_rate='NaN'::numeric
         or monthly_rate<>round(monthly_rate,2) or p->>'terms' is distinct from 'advance' then
        raise exception 'Enter a positive monthly price in dollars and cents.';
      end if;
      period_num:=(extract(year from today)-extract(year from anchor_day))::int*12
                  + (extract(month from today)-extract(month from anchor_day))::int;
      if (anchor_day+make_interval(months=>period_num))::date<=today then period_num:=period_num+1; end if;
      period_end:=(anchor_day+make_interval(months=>period_num))::date-1;
      if last_day is distinct from period_end or quote<>period_num*monthly_rate then
        raise exception 'Review the monthly dates and total.';
      end if;
      select jsonb_agg(jsonb_build_object('start',d,'due',d,'end',until_day,'amount',monthly_rate) order by d)
        into periods from (
          select (anchor_day+make_interval(months=>i))::date d,
                 (anchor_day+make_interval(months=>i+1))::date-1 until_day
            from generate_series(0,period_num-1) i
        ) months;
    elsif plan in ('standard','credit') then
      base_time:=prior_arrival;
      unit_rate:=case plan when 'credit' then 31 else 30 end;
      days_due:=greatest(1,last_day-anchor_day,ceil(extract(epoch from (now()-prior_arrival))/86400)::int);
      if quote<>days_due*unit_rate then raise exception 'Review the daily rate and elapsed days.'; end if;
    end if;
    update rentals set arrival=prior_arrival,checked_in=prior_arrival,rate_plan=plan,
      rate_start=base_time,daily_rate=unit_rate,billed_days=days_due,months=periods where id=rid;

    if jsonb_typeof(receipts) is distinct from 'array' then raise exception 'Review prior payments.'; end if;
    for item in select value from jsonb_array_elements(receipts) loop
      if coalesce(item->>'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         or (item->>'day')::date>=today or coalesce(item->>'method','') not in ('Cash','Zelle','Square')
         or coalesce((item->>'amount')::numeric,0)<=0
         or (plan='monthly' and item->>'month' is null) then
        raise exception 'Enter a prior payment before today with its amount, invoice and method.';
      end if;
      received_day:=(item->>'day')::date;
      -- Use normal payment validation, attribution, invoice caps and audit.
      receipt_id:=(gt_internal.parking_before_discounts('payment',jsonb_build_object(
        'rental',rid,'amount',item->>'amount','method',item->>'method',
        'billingMonth',coalesce((item->>'month')::int,1),
        'note','Prior payment (date only) · '||received_day,
        'reason','Prior payment received '||received_day||' · '||reason
      ))->>'record')::int;
      -- Date-only legacy receipts use noon Eastern. Events keep the entry time.
      update payments set created=(received_day+time '12:00') at time zone lot_zone
        where id=receipt_id and rental=rid;
      if not found then raise exception 'Unable to record prior payment.'; end if;
    end loop;
  end;
end if;
$new$ || snapshot);
  execute body;
end
$migration$;
