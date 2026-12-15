-- Reschedule in place under the same write lock and overlap constraint as new bookings.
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
lot_zone constant text := 'America/New_York';
today date := (now() at time zone lot_zone)::date;
first_day date := (p->>'arrivalDate')::date;
last_day date := (p->>'departureDate')::date;
begin
select role into access_role from employees where id=actor;
if access_role is null or access_role='disabled' then raise exception 'Employee access required'; end if;
if op='read' then
return jsonb_build_object('me',actor,
'employees',(select jsonb_agg(e) from employees e),
'spaces',(select jsonb_agg(s order by id) from spaces s),
'customers',coalesce((select jsonb_agg(c order by id desc) from customers c),'[]'),
'contacts',coalesce((select jsonb_agg(c) from contacts c),'[]'),
'vehicles',coalesce((select jsonb_agg(v) from vehicles v),'[]'),
'rentals',coalesce((select jsonb_agg(b order by id desc) from rentals b),'[]'),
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
insert into events(employee,action,details) values(actor,op,jsonb_build_object('input',p-'receipt','before',previous,'rental',rid,'customer',cid,'vehicle',vid,'record',new_id));
return jsonb_build_object('rental',rid,'customer',cid,'vehicle',vid,'record',new_id);
exception when exclusion_violation or unique_violation then raise exception 'Space or vehicle already assigned. Refresh and choose another.';
end $$;
revoke all on function parking(text,jsonb) from public,anon;
grant execute on function parking(text,jsonb) to authenticated;
