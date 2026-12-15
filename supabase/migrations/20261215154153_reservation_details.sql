create index if not exists events_stay_idx on public.events ((details->>'rental'),id);
create index if not exists payments_stay_idx on public.payments (rental);

create or replace function public.parking(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
actor uuid:=auth.uid(); access_role text; rid int:=(p->>'rental')::int;
sid int:=(p->>'space')::int; cid int:=(p->>'customer')::int; vid int:=(p->>'vehicle')::int;
start_at timestamptz; finish timestamptz:=(p->>'departure')::timestamptz;
amt numeric(12,2):=(p->>'amount')::numeric; reason text:=nullif(trim(p->>'reason'),'');
r rentals; pay payments; new_id int; previous jsonb;
plan text := p->>'ratePlan';
base_time timestamptz;
unit_rate numeric(12,2);
days_due integer;
new_price numeric(12,2);
received numeric(12,2);
saved jsonb;
affected jsonb;
lot_zone constant text := 'America/New_York';
today date := (now() at time zone lot_zone)::date;
first_day date := (p->>'arrivalDate')::date;
last_day date := (p->>'departureDate')::date;
begin
select role into access_role from employees where id=actor;
if access_role is null or access_role='disabled' then raise exception 'Employee access required'; end if;
if op='history' then
  select * into strict r from rentals where id=rid;
  -- Older records stored only the previous row. The next edit's before-image
  -- gives the prior result. For the last edit the current row is authoritative.
  return (
    with edits as (
      select e.id,e.action,e.created,e.employee,e.details,
        lead(e.details->'before') over (order by e.id) as following
      from events e
      where e.details->>'rental'=rid::text
        and e.action in ('reserve','walk','checkin','checkout','cancel','reschedule','extend','move','price','details')
    ), changes as (
      select id,action,created,employee,details,
        coalesce(details->'after',following,to_jsonb(r)) as result,null::jsonb as transaction_data
      from edits
      union all
      select e.id,e.action,e.created,e.employee,e.details,e.details->'after',null::jsonb
      from events e where e.action in ('editProfile','editVehicle')
        and e.details->'affected' @> jsonb_build_array(rid)
      union all
      select e.id,e.action,e.created,e.employee,e.details,null::jsonb,
        jsonb_build_object('id',t.id,'amount',t.amount,'method',t.method,'original',t.original)
      from payments t join events e on e.action=t.kind and e.details->>'record'=t.id::text
      where t.rental=rid and e.action in ('payment','refund','correction')
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',h.id,'action',h.action,'at',h.created,
      'actor',coalesce(h.details->>'actorName',staff.name),
      'before',case when h.transaction_data is null then h.details->'before' end,
      'after',h.result,'payment',h.transaction_data,'reason',h.details->'input'->>'reason',
      'legacy',not (h.details ? 'actorName')
    ) order by h.id desc),'[]'::jsonb)
    from changes h join employees staff on staff.id=h.employee
  );
end if;
if op='read' then
return jsonb_build_object('me',actor,
'employees',(select jsonb_agg(e) from employees e),
'spaces',(select jsonb_agg(s order by id) from spaces s),
'customers',coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('revision',md5(to_jsonb(c)::text)) order by id desc) from customers c),'[]'),
'contacts',coalesce((select jsonb_agg(c) from contacts c),'[]'),
'vehicles',coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object('revision',md5(to_jsonb(v)::text))) from vehicles v),'[]'),
'rentals',coalesce((select jsonb_agg(to_jsonb(b) || jsonb_build_object('revision',md5(to_jsonb(b)::text)) order by id desc) from rentals b),'[]'),
'payments',coalesce((select jsonb_agg(a order by id desc) from payments a),'[]'),
'expenses',coalesce((select jsonb_agg(to_jsonb(x)-'receipt'||jsonb_build_object('attached',receipt is not null) order by day desc) from expenses x),'[]'));
end if;
if op='receipt' then return (select to_jsonb(receipt) from expenses where id=(p->>'id')::int); end if;
if op in ('layout','employee','refund','correction') and access_role<>'admin' then raise exception 'Admin required'; end if;
-- Serialize short writes for this single lot, including maintenance vs. arrivals.
perform id from spaces where id=1 for update;
if rid is not null then
select * into strict r from rentals where id=rid for update;
previous:=to_jsonb(r);
end if;
if op in ('reserve','walk','extend','move') and last_day is not null then
  if last_day < today or last_day < first_day then raise exception 'Check parking dates'; end if;
  finish := (last_day+1)::timestamp at time zone lot_zone;
end if;
if op='reserve' and first_day is not null then
  if first_day < today or last_day is null then raise exception 'Check parking dates'; end if;
  p := p || jsonb_build_object('arrival',greatest(now(),first_day::timestamp at time zone lot_zone));
end if;
if op in ('reserve','walk','price') and plan is not null then
  if plan in ('standard','credit') then
    base_time := case op when 'reserve' then (p->>'arrival')::timestamptz
                         when 'walk' then now() else r.checked_in end;
    unit_rate := case plan when 'credit' then 31 else 30 end;
    if last_day is not null or (op='price' and (r.departure_date is not null or r.departure is null)) then
      days_due := greatest(1,coalesce(last_day,r.departure_date,today)-(base_time at time zone lot_zone)::date);
    else
      -- Timed clients and previously quoted stays retain elapsed-time pricing.
      days_due := greatest(1,ceil(extract(epoch from
        ((case when op='price' then coalesce(r.departure,now()) else finish end)-base_time))/86400)::int);
    end if;
    if op <> 'price' and finish is null then
      raise exception 'Choose a departure or set the price later.';
    end if;
    if (p->>'price')::numeric is distinct from days_due * unit_rate then
      raise exception 'The billable duration changed. Review the total and try again.';
    end if;
  elsif plan <> 'monthly' or coalesce((p->>'price')::numeric,0) < 0.01 then
    raise exception 'Enter a positive monthly price.';
  end if;
end if;
if op in ('block','reserve','walk','move','checkin') then
if op='checkin' then sid:=r.space;end if;
if not exists(select from spaces where id=sid and blocked is null) then raise exception 'Space unavailable'; end if;
end if;
if op in ('cancel','block','correction','refund') and reason is null then raise exception 'Enter a reason';end if;
case
when op='employee' then
if (p->>'id')::uuid=actor then raise exception 'Cannot change your own access';end if;
insert into employees values((p->>'id')::uuid,p->>'name',p->>'role') on conflict(id) do update set role=excluded.role,name=excluded.name;
when op='editProfile' then
  select to_jsonb(c) into strict previous from customers c where id=cid for update;
  if md5(previous::text) is distinct from p->>'revision' then
    raise exception 'Customer changed. Reopen this profile.';
  end if;
  update customers set name=trim(p->>'name'),
    company=case when p ? 'company' then true when company then false else company end,phone=p->>'phone',
    email=p->>'email',notes=p->>'memo' where id=cid;
when op='editVehicle' then
  select to_jsonb(v) into strict previous from vehicles v where id=vid and customer=cid for update;
  if md5(previous::text) is distinct from p->>'revision' then
    raise exception 'Vehicle changed. Reopen this profile.';
  end if;
  if trim(concat(p->>'plate',p->>'unit',p->>'trailer'))='' then
    raise exception 'Enter a plate, unit or trailer.';
  end if;
  update vehicles set plate=upper(p->>'plate'),unit=p->>'unit',
    trailer=upper(p->>'trailer'),notes=p->>'vehicleNotes' where id=vid and customer=cid;
when op='details' and r.state in ('reserved','active') then
  if md5(previous::text) is distinct from p->>'revision' then
    raise exception 'Stay changed. Reopen it before editing.';
  end if;
  if not exists(select from customers where id=cid) or
     (vid is not null and not exists(select from vehicles where id=vid and customer=cid)) then
    raise exception 'Select a vehicle belonging to this customer.';
  end if;
  select coalesce(sum(amount),0) into received from payments where rental=rid;
  if cid<>r.customer and received<>0 and (p->>'confirmPayments') is distinct from 'on' then
    raise exception 'Confirm the payment history stays with this reservation.';
  end if;
  if plan='keep' then
    new_price:=r.price;
    plan:=r.rate_plan;
    base_time:=r.rate_start;
    unit_rate:=r.daily_rate;
    days_due:=r.billed_days;
  else
    if reason is null then raise exception 'Give a reason for changing the rate.'; end if;
    if plan in ('standard','credit') then
      if r.departure is null then raise exception 'Set a departure first.'; end if;
      base_time:=coalesce(r.rate_start,r.checked_in,r.arrival);
      days_due:=coalesce(r.billed_days,greatest(1,coalesce(r.departure_date,(r.departure at time zone lot_zone)::date)-(base_time at time zone lot_zone)::date));
      unit_rate:=case plan when 'credit' then 31 else 30 end;
      new_price:=days_due*unit_rate;
    elsif plan in ('monthly','fixed') then
      new_price:=(p->>'price')::numeric;
      if plan='fixed' then plan:=null; end if;
    else
      raise exception 'Choose a rate.';
    end if;
    if new_price is null or new_price<=0 or new_price='NaN'::numeric or new_price is distinct from (p->>'price')::numeric then
      raise exception 'Review the new price.';
    end if;
    if new_price<received then raise exception 'The new total is below payments received.'; end if;
  end if;
  update rentals set customer=cid,vehicle=vid,terms=p->>'terms',notes=p->>'notes',
    price=new_price,rate_plan=plan,rate_start=base_time,daily_rate=unit_rate,billed_days=days_due
    where id=rid;
when op='layout' then
update spaces set x=(p->>'x')::numeric,y=(p->>'y')::numeric,angle=(p->>'angle')::int where id=sid;
when op='block' then
if exists(select from rentals where space=sid and state in ('active','reserved')) then raise exception 'Move or cancel assignments first';end if;
update spaces set blocked=reason where id=sid;
when op='unblock' then update spaces set blocked=null where id=sid;
when op='contact' then insert into contacts(customer,name,phone,email) values(cid,p->>'name',p->>'phone',p->>'email') returning id into new_id;
when op in ('customer','vehicle','reserve','walk') then
if cid is null then
insert into customers(name,company,phone,email,notes) values(p->>'name',p->>'company'='on',p->>'phone',p->>'email',p->>'memo') returning id into cid;
end if;
if vid is null and (op='vehicle' or concat(p->>'plate',p->>'trailer',p->>'unit')<>'') then
insert into vehicles(customer,plate,trailer,unit,notes) values(cid,upper(p->>'plate'),p->>'trailer',p->>'unit',p->>'vehicleNotes') returning id into vid;
end if;
if op in ('reserve','walk') then
start_at:=case when op='walk' then now() else (p->>'arrival')::timestamptz end;
if (op='reserve' and (finish is null or p->>'price' is null)) or start_at<now() or finish<=start_at then raise exception 'Check arrival and departure times'; end if;
insert into rentals(customer,vehicle,space,arrival,departure,checked_in,state,price,terms,notes,rate_plan,rate_start,daily_rate,billed_days,departure_date)
values(cid,vid,sid,start_at,finish,case when op='walk' then now() end,case when op='walk' then 'active' else 'reserved' end,(p->>'price')::numeric,p->>'terms',p->>'notes',plan,base_time,unit_rate,days_due,last_day) returning id into rid;
end if;
when op='reschedule' and r.state in ('reserved','active') then
  if r.arrival is distinct from (p->>'previousArrival')::timestamptz
     or r.departure is distinct from (p->>'previousDeparture')::timestamptz
     or r.space is distinct from (p->>'previousSpace')::int
     or r.state is distinct from (p->>'previousState') then
    raise exception 'This stay changed. Reopen it to review the current dates.';
  end if;
  if last_day is null or last_day < today then
    raise exception 'Choose a departure date of today or later.';
  end if;
  if r.state='reserved' then
    if first_day is null or first_day < today or first_day > last_day then
      raise exception 'Check the arrival and departure dates.';
    end if;
    start_at := greatest(now(),first_day::timestamp at time zone lot_zone);
    base_time := start_at;
  else
    if first_day is not null then raise exception 'Check-in is already recorded.'; end if;
    start_at := r.arrival;
    base_time := coalesce(r.rate_start,r.checked_in);
  end if;
  finish := (last_day+1)::timestamp at time zone lot_zone;
  if not exists(select from spaces where id=r.space and blocked is null) or
     exists(select from rentals where space=r.space and id<>rid and state='active' and departure<=now()) then
    raise exception 'Space unavailable. Check the parking map.';
  end if;
  if r.daily_rate is not null then
    days_due := greatest(1,last_day-(base_time at time zone lot_zone)::date);
    if days_due*r.daily_rate < (select coalesce(sum(amount),0) from payments where rental=rid) then
      raise exception 'The new total is below payments received. Review payments before shortening this stay.';
    end if;
  end if;
  update rentals set arrival=start_at,departure=finish,departure_date=last_day,
    rate_start=case when daily_rate is not null then base_time else rate_start end,
    billed_days=coalesce(days_due,billed_days),
    price=coalesce(days_due*daily_rate,price)
  where id=rid;
when op='checkin' and r.state='reserved' and finish is null and r.departure>now() then
update rentals set state='active',arrival=now(),checked_in=now() where id=rid;
when op='move' and r.state in ('active','reserved') then
update rentals set space=sid,arrival=case when state='active' then now() else arrival end,
departure=coalesce(finish,departure),departure_date=case when finish is null then departure_date else last_day end where id=rid;
when op='extend' and r.state in ('active','reserved') and finish>greatest(r.departure,now()) then
update rentals set departure=finish,departure_date=last_day where id=rid;
when op='price' and r.state='active' and r.price is null then
update rentals set price=(p->>'price')::numeric,rate_plan=plan,rate_start=base_time,daily_rate=unit_rate,billed_days=days_due where id=rid;
when op='checkout' and r.state='active' and r.price is not null then update rentals set state='closed',checked_out=now() where id=rid;
when op='cancel' and r.state='reserved' then update rentals set state='cancelled' where id=rid;
when op='payment' and r.state<>'cancelled' and r.price is not null and amt>0 then
if amt+(select coalesce(sum(amount),0) from payments where rental=rid)>r.price then raise exception 'Payment exceeds balance';end if;
insert into payments(rental,amount,method,employee,note,kind) values(rid,amt,p->>'method',actor,p->>'note',op) returning id into new_id;
when op in ('correction','refund') and amt>0 then
select * into strict pay from payments where id=(p->>'original')::int and amount>0;
if amt>pay.amount+(select coalesce(sum(amount),0) from payments where original=pay.id) then raise exception 'Amount exceeds remaining receipt';end if;
insert into payments(rental,amount,method,employee,note,original,kind) values(pay.rental,-amt,pay.method,actor,reason,pay.id,op) returning id into new_id;
when op='expense' then
insert into expenses(amount,day,category,description,employee,receipt) values(amt,(p->>'day')::date,p->>'category',p->>'description',actor,p->>'receipt') returning id into new_id;
else raise exception 'Invalid action or amount. Refresh and check dates and status.';
end case;
if op in ('extend','move') and finish is not null and r.daily_rate is not null then
  days_due := greatest(r.billed_days,case when last_day is not null
    then last_day-(r.rate_start at time zone lot_zone)::date
    else ceil(extract(epoch from (finish-r.rate_start))/86400)::int end);
  update rentals set billed_days=days_due,price=days_due*r.daily_rate where id=rid;
end if;
-- Capture only profiles linked at the moment of correction. Later bookings
-- must not inherit a customer's earlier profile history.
if op='editProfile' then
  select to_jsonb(c) into saved from customers c where c.id=cid;
  select jsonb_agg(id) into affected from rentals where customer=cid;
elsif op='editVehicle' then
  select to_jsonb(v) into saved from vehicles v where v.id=vid;
  select jsonb_agg(id) into affected from rentals where vehicle=vid;
elsif op in ('reserve','walk','checkin','checkout','cancel','reschedule','extend','move','price','details') then
  select to_jsonb(b) into saved from rentals b where b.id=rid;
end if;
insert into events(employee,action,details) values(actor,op,jsonb_build_object(
  'input',p-'receipt','before',previous,'after',saved,'affected',affected,
  'actorName',(select name from employees where id=actor),
  'rental',case when op in ('correction','refund') then pay.rental else rid end,
  'customer',cid,'vehicle',vid,'record',new_id));
return jsonb_build_object('rental',rid,'customer',cid,'vehicle',vid,'record',new_id);
exception when exclusion_violation or unique_violation then raise exception 'Space or vehicle already assigned. Refresh and choose another.';
end $$;
revoke all on function parking(text,jsonb) from public,anon;
grant execute on function parking(text,jsonb) to authenticated;
