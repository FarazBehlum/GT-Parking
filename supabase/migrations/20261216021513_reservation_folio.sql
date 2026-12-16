alter table public.payments add column if not exists is_advance boolean not null default false;

-- One current close per Eastern day. Later entries require another count.
create table if not exists public.daily_closes (
  id bigint generated always as identity primary key,
  business_day date not null,
  employee uuid not null references public.employees(id),
  created timestamptz not null default clock_timestamp(),
  last_receipt integer not null,
  expected jsonb not null,
  counted jsonb not null,
  explanation text,
  unique (business_day,last_receipt)
);
alter table public.daily_closes enable row level security;
revoke all on public.daily_closes from public, anon, authenticated;
create index if not exists daily_closes_employee on public.daily_closes(employee);
create index if not exists payments_created on public.payments(created);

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
driver_id integer:=(p->>'driver')::integer;
account integer;
units jsonb;
unit_row jsonb;
reservation jsonb;
group_ids int[]:='{}';
is_lease boolean:=op='reserve' and p->>'ratePlan'='lease';
anchor_day date;
periods jsonb;
period_num integer;
renewal_day date;
period_end date;
period_amount numeric(12,2);
new_price numeric(12,2);
close_day date; last_id int; expected jsonb; counted jsonb; tender text;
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
        and e.action in ('reserve','walk','checkin','checkout','noShow','cancel','reschedule','extend','move','price','details','renew','endLease')
    ), changes as (
      select id,action,created,employee,details,
        coalesce(details->'after',following,to_jsonb(r)) as result,null::jsonb as transaction_data
      from edits
      union all
      select e.id,e.action,e.created,e.employee,e.details,e.details->'after',null::jsonb
      from events e where e.action in ('editProfile','editVehicle','authorize','revokeDriver')
        and e.details->'affected' @> jsonb_build_array(rid)
      union all
      select e.id,e.action,e.created,e.employee,e.details,null::jsonb,
        jsonb_build_object('id',t.id,'amount',t.amount,'advance',t.is_advance,'month',t.billing_month,'method',t.method,'original',t.original)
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
'desk',coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from desk_items i where i.closed_at is null),'[]'),
'activity',coalesce((select jsonb_agg(a order by a.id desc) from (
  select e.id,e.created,e.action,coalesce(e.details->>'actorName',staff.name) as actor,
    e.details->'rental' as rental,coalesce(e.details->'after'->>'space',e.details->'input'->>'space') as space,
    e.details->'record' as record
  from (select * from events order by id desc limit 75) e
  join employees staff on staff.id=e.employee
) a),'[]'),
'employees',(select jsonb_agg(e) from employees e),
'spaces',(select jsonb_agg(s order by id) from spaces s),
'customers',coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('revision',md5(to_jsonb(c)::text)) order by id desc) from customers c),'[]'),
'contacts',coalesce((select jsonb_agg(c) from contacts c),'[]'),
'vehicles',coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object('revision',md5(to_jsonb(v)::text))) from vehicles v),'[]'),
'rentals',coalesce((select jsonb_agg(to_jsonb(b) || case when b.lease_type is not null and b.state='reserved' and b.departure<=now()
  then jsonb_build_object('state','closed') else '{}'::jsonb end || jsonb_build_object('revision',md5(to_jsonb(b)::text)) order by id desc) from rentals b),'[]'),
'closes',coalesce((select jsonb_agg(c order by id desc) from daily_closes c),'[]'),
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
if is_lease then
  if first_day is null or last_day is null or (p->>'price')::numeric is null
     or (p->>'price')::numeric<=0 or (p->>'price')::numeric='NaN'::numeric
     or (p->>'price')::numeric<>(p->>'price')::numeric(12,2) then
    raise exception 'Enter lease dates and a positive full-term amount.';
  end if;
  plan:=null;
end if;
if r.lease_type is not null and op in ('move','checkin','checkout','extend','details','noShow','cancel','reschedule','renew','price') then
  raise exception 'The space is leased. Use End lease with a reason to release it.';
end if;
-- A renewed contract cannot be repriced through the single-charge editor.
if jsonb_array_length(r.months)>0 and
 (op in ('reschedule','extend') or (op='move' and (finish is not null or last_day is not null))
 or (op='details' and plan is distinct from 'keep')) then
  raise exception 'Confirmed months are fixed. Use Renew month for the next charge.';
end if;
if op in ('move','reschedule') and p ? 'revision' and md5(previous::text) is distinct from p->>'revision' then
  raise exception 'This stay changed. Reopen it to review the current price.';
end if;
if op='closeDay' then
  close_day := (p->>'day')::date;
  if close_day is null or close_day>today then raise exception 'Choose today or an earlier day.'; end if;
  select coalesce(max(id),0), jsonb_build_object(
    'Cash',coalesce(sum(amount) filter(where method='Cash'),0),
    'Zelle',coalesce(sum(amount) filter(where method='Zelle'),0),
    'Square',coalesce(sum(amount) filter(where method='Square'),0))
  into last_id, expected from payments
  where created >= (close_day::timestamp at time zone lot_zone)
    and created < ((close_day+1)::timestamp at time zone lot_zone);
  if last_id is distinct from (p->>'lastReceipt')::int then
    raise exception 'Receipts changed. Refresh and recount.';
  end if;
  if exists(select from daily_closes where business_day=close_day and last_receipt=last_id) then
    raise exception 'Already closed. Refresh to see the saved count.';
  end if;
  counted := '{}';
  foreach tender in array array['Cash','Zelle','Square'] loop
    amt := (p->>tender)::numeric;
    if amt is null or amt='NaN'::numeric or amt<>(p->>tender)::numeric then
      raise exception 'Enter all three amounts to the cent.';
    end if;
    counted := counted || jsonb_build_object(tender,amt);
  end loop;
  if counted<>expected and reason is null then raise exception 'Explain the difference before closing.'; end if;
  insert into daily_closes(business_day,employee,last_receipt,expected,counted,explanation)
    values(close_day,actor,last_id,expected,counted,reason);
  return jsonb_build_object('closed',close_day);
end if;
if op='collect' then
  if rid is null or md5(previous::text) is distinct from p->>'revision'
    or (select coalesce(max(id),0) from payments where rental=rid) is distinct from (p->>'lastReceipt')::int then
    raise exception 'Stay or receipts changed. Refresh and review the balance.';
  end if;
  units:=(p->>'parts')::jsonb;
  if jsonb_typeof(units) is distinct from 'array' or jsonb_array_length(units) not between 1 and 3 then
    raise exception 'Enter one to three payments.';
  end if;
  for unit_row in select value from jsonb_array_elements(units) loop
    perform public.parking('payment',jsonb_build_object('rental',rid,'billingMonth',p->>'billingMonth',
      'advance',p->>'advance','method',unit_row->>'method','amount',unit_row->>'amount','note',unit_row->>'note'));
  end loop;
  return jsonb_build_object('rental',rid);
end if;
if op='groupReserve' then
  if not exists(select from customers where id=cid and company) or first_day is null or last_day is null then
    raise exception 'Choose a company and both dates.';
  end if;
  units:=(p->>'units')::jsonb;
  if jsonb_typeof(units) is distinct from 'array' or jsonb_array_length(units) not between 2 and 130 then
    raise exception 'Choose at least two spaces.';
  end if;
  if plan is null or plan not in ('standard','credit','monthly') then raise exception 'Choose a group rate.'; end if;
  if exists(select 1 from jsonb_array_elements(units) x where x->>'vehicle' is not null group by (x->>'vehicle')::int having count(*)>1) then
    raise exception 'Assign each vehicle to one space.';
  end if;
  -- Reuse the single-stay validation in the same transaction. Any exception
  -- rolls back all the bookings and their events.
  for unit_row in select value from jsonb_array_elements(units) loop
    if unit_row->>'vehicle' is not null and not exists(select from vehicles where customer=cid and id=(unit_row->>'vehicle')::int) then
      raise exception 'Select vehicles belonging to this company.';
    end if;
    reservation:=public.parking('reserve',jsonb_build_object(
      'bookingName',p->>'bookingName','customer',cid,'vehicle',unit_row->>'vehicle','space',unit_row->>'space',
      'arrivalDate',first_day,'departureDate',last_day,'terms',p->>'terms',
      'ratePlan',plan,'price',p->>'price','notes',p->>'notes'));
    group_ids:=array_append(group_ids,(reservation->>'rental')::int);
  end loop;
  update rentals set group_id=group_ids[1] where id=any(group_ids);
  return jsonb_build_object('rentals',group_ids);
end if;
if op in ('reserve','walk','extend','move') and last_day is not null then
  if last_day < today or last_day < first_day then raise exception 'Check parking dates'; end if;
  finish := (last_day+1)::timestamp at time zone lot_zone;
end if;
if op in ('reserve','walk') and plan='monthly' then
  p:=p||jsonb_build_object('terms','advance');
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
if op in ('reserve','walk') and exists(select from rentals where space=sid and state='active' and departure<=now()) then
  raise exception 'Space already assigned. Check the truck out first.';
end if;
if op='checkin' or (op='details' and r.state='active' and cid<>r.customer) then
  account:=case when op='checkin' then r.customer else cid end;
  if exists(select from customers where id=account and company) then
    if driver_id is null and p->>'confirmed'='on' and nullif(trim(p->>'driverName'),'') is not null then
      insert into contacts(customer,name,phone,authorized) values(account,trim(p->>'driverName'),p->>'driverPhone',true) returning id into driver_id;
    end if;
    if not exists(select from contacts where id=driver_id and customer=account and authorized) then
      raise exception 'Select a currently authorized driver for this company.';
    end if;
  else driver_id:=null; end if;
end if;
if op in ('noShow','cancel','block','correction','refund') and reason is null then raise exception 'Enter a reason';end if;
case
when op='endLease' and r.lease_type='term' and r.state='reserved' and r.departure>now() then
  if reason is null then raise exception 'Give a reason for ending the lease.'; end if;
  if md5(previous::text) is distinct from p->>'revision' then raise exception 'Lease changed. Reopen the stay.'; end if;
  update rentals set state='closed',checked_out=now() where id=rid;
when op='renew' and r.state in ('active','reserved') and r.rate_plan='monthly' then
  if md5(previous::text) is distinct from p->>'revision' then raise exception 'Stay changed. Reopen the agreement.'; end if;
  anchor_day:=coalesce(r.monthly_start,(coalesce(r.checked_in,r.arrival) at time zone lot_zone)::date);
  periods:=r.months;
  period_num:=greatest(1,jsonb_array_length(periods));
  -- Always count from the anchor, so Jan 31 returns to Mar 31 after February.
  renewal_day:=(anchor_day+make_interval(months=>period_num))::date;
  period_end:=(anchor_day+make_interval(months=>period_num+1))::date-1;
  if first_day is distinct from renewal_day or last_day is distinct from period_end then raise exception 'Review the renewal dates.'; end if;
  if (r.arrival at time zone lot_zone)::date>period_end then raise exception 'Review the current stay dates.'; end if;
  if r.departure is null or coalesce(r.departure_date,(r.departure at time zone lot_zone)::date) not between renewal_day-1 and renewal_day then
    raise exception 'Review the current departure before renewing. Set it to the day before the anniversary or the anniversary.';
  end if;
  if jsonb_array_length(periods)=0 then
    periods:=jsonb_build_array(jsonb_build_object('start',anchor_day,'end',renewal_day-1,'amount',r.price,
      'due',case when r.terms='departure' then coalesce(r.departure_date,renewal_day-1) else anchor_day end));
  end if;
  new_price:=(p->>'price')::numeric;
  if new_price is null or new_price<=0 or new_price='NaN'::numeric or new_price<>(p->>'price')::numeric then raise exception 'Enter a positive monthly rate in cents or dollars.'; end if;
  if new_price<>(periods->-1->>'amount')::numeric and reason is null then raise exception 'Give a reason for changing the monthly rate.'; end if;
  if not exists(select from spaces where id=r.space and blocked is null) or
    exists(select from rentals where space=r.space and id<>rid and state='active' and departure<=now()) then
    raise exception 'Space unavailable. Review the parking map.';
  end if;
  update rentals set monthly_start=anchor_day,
    months=periods||jsonb_build_array(jsonb_build_object('start',renewal_day,'end',period_end,'due',renewal_day,'amount',new_price)),
    price=r.price+new_price,departure_date=period_end,departure=(period_end+1)::timestamp at time zone lot_zone
    where id=rid;
when op='wait' then
  if nullif(trim(p->>'name'),'') is null or length(regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g'))<7 or
    first_day is null or first_day<today or last_day is null or last_day<first_day then
    raise exception 'Enter a name, phone and valid requested dates.';
  end if;
  insert into desk_items(kind,employee,name,phone,plate,arrival,departure,note)
  values('wait',actor,trim(p->>'name'),trim(p->>'phone'),upper(trim(p->>'plate')),first_day,last_day,trim(p->>'note')) returning id into new_id;
when op='handover' then
  if nullif(trim(p->>'note'),'') is null then raise exception 'Enter a shift note.'; end if;
  insert into desk_items(kind,employee,note) values('handover',actor,trim(p->>'note')) returning id into new_id;
when op in ('closeWait','completeNote') then
  update desk_items set closed_at=now(),closed_by=actor where id=(p->>'item')::int and closed_at is null
    and kind=case when op='closeWait' then 'wait' else 'handover' end returning id into new_id;
  if not found then raise exception 'This item has already been handled.'; end if;
when op='noShow' and r.state='reserved' then
  if md5(previous::text) is distinct from p->>'revision' then raise exception 'Reservation changed. Reopen it.'; end if;
  if (r.arrival at time zone lot_zone)::date>today then raise exception 'Wait until the arrival date.'; end if;
  update rentals set state='cancelled',no_show=true where id=rid;
when op='employee' then
if (p->>'id')::uuid=actor then raise exception 'Cannot change your own access';end if;
insert into employees values((p->>'id')::uuid,p->>'name',p->>'role') on conflict(id) do update set role=excluded.role,name=excluded.name;
when op in ('authorize','revokeDriver') then
  if p->>'confirmed' is distinct from 'on' or not exists(select from customers where id=cid and company) then
    raise exception 'Confirm this driver change with the company.';
  end if;
  if op='authorize' and p->>'contact' is null then
    if nullif(trim(p->>'name'),'') is null then raise exception 'Enter a driver name.'; end if;
    insert into contacts(customer,name,phone,email,authorized) values(cid,trim(p->>'name'),p->>'phone',p->>'email',true) returning id into new_id;
  else
    new_id:=(p->>'contact')::int;
    select to_jsonb(c) into strict previous from contacts c where id=new_id and customer=cid for update;
    if (previous->>'authorized')::boolean = (op='authorize') then raise exception 'Driver status changed. Reopen this profile.'; end if;
    update contacts set authorized=op='authorize' where customer=cid and id=new_id;
  end if;
when op='editProfile' then
  select to_jsonb(c) into strict previous from customers c where id=cid for update;
  if md5(previous::text) is distinct from p->>'revision' then
    raise exception 'Customer changed. Reopen this profile.';
  end if;
  if (previous->>'company')::boolean and p->>'company'='off' and
    (exists(select from rentals where customer=cid and state in ('reserved','active'))
     or exists(select from contacts where customer=cid and authorized)) then
    raise exception 'Resolve open stays and revoke driver authorizations before changing a company to an individual.';
  end if;
  update customers set name=trim(p->>'name'),
    company=case when p ? 'company' then p->>'company'='on' else company end,phone=p->>'phone',
    email=p->>'email',notes=p->>'memo',billing_address=case when p ? 'billingAddress' then nullif(p->>'billingAddress','') else billing_address end where id=cid;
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
  update rentals set driver=case when customer=cid then driver when state='active' then driver_id else null end,
    customer=cid,vehicle=vid,terms=p->>'terms',notes=p->>'notes',
    price=new_price,rate_plan=plan,rate_start=base_time,daily_rate=unit_rate,billed_days=days_due
    where id=rid;
when op='layout' then
update spaces set x=(p->>'x')::numeric,y=(p->>'y')::numeric,angle=(p->>'angle')::int where id=sid;
when op='block' then
if exists(select from rentals where space=sid and state in ('active','reserved') and (lease_type is null or departure>now())) then raise exception 'Move or cancel assignments first';end if;
update spaces set blocked=reason where id=sid;
when op='unblock' then update spaces set blocked=null where id=sid;
when op='contact' then insert into contacts(customer,name,phone,email) values(cid,p->>'name',p->>'phone',p->>'email') returning id into new_id;
when op in ('customer','vehicle','reserve','walk') then
if cid is null then
insert into customers(name,company,phone,email,notes,billing_address) values(p->>'name',p ? 'company',p->>'phone',p->>'email',p->>'memo',p->>'billingAddress') returning id into cid;
end if;
if vid is null and (op='vehicle' or concat(p->>'plate',p->>'trailer',p->>'unit')<>'') then
insert into vehicles(customer,plate,trailer,unit,notes) values(cid,upper(p->>'plate'),p->>'trailer',p->>'unit',p->>'vehicleNotes') returning id into vid;
end if;
if op in ('reserve','walk') then
if op='walk' and exists(select from customers where id=cid and company) then
  if driver_id is null and p->>'confirmed'='on' and nullif(trim(p->>'driverName'),'') is not null then
    insert into contacts(customer,name,phone,authorized) values(cid,trim(p->>'driverName'),p->>'driverPhone',true) returning id into driver_id;
  end if;
  if not exists(select from contacts where id=driver_id and customer=cid and authorized) then
    raise exception 'Select a currently authorized driver for this company.';
  end if;
else driver_id:=null; end if;
start_at:=case when op='walk' then now() else (p->>'arrival')::timestamptz end;
if (op='reserve' and (finish is null or p->>'price' is null)) or start_at<now() or finish<=start_at then raise exception 'Check arrival and departure times'; end if;
insert into rentals(customer,vehicle,driver,space,arrival,departure,checked_in,state,price,terms,notes,rate_plan,rate_start,daily_rate,billed_days,departure_date)
values(cid,vid,driver_id,sid,start_at,finish,case when op='walk' then now() end,case when op='walk' then 'active' else 'reserved' end,(p->>'price')::numeric,p->>'terms',p->>'notes',plan,base_time,unit_rate,days_due,last_day) returning id into rid;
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
update rentals set monthly_start=case when r.rate_plan='monthly' then coalesce(r.monthly_start,(r.arrival at time zone lot_zone)::date) end,driver=driver_id,state='active',arrival=now(),checked_in=now() where id=rid;
when op='move' and r.state in ('active','reserved') then
update rentals set space=sid,arrival=case when state='active' then now() else arrival end,
departure=coalesce(finish,departure),departure_date=case when finish is null then departure_date else last_day end where id=rid;
when op='extend' and r.state in ('active','reserved') and finish>greatest(r.departure,now()) then
update rentals set departure=finish,departure_date=last_day where id=rid;
when op='price' and r.state='active' and r.price is null then
if (p->>'price')::numeric < (select coalesce(sum(amount),0) from payments where rental=rid) then
  raise exception 'The agreed price is below advances received. Review receipts first.';
end if;
update rentals set price=(p->>'price')::numeric,rate_plan=plan,rate_start=base_time,daily_rate=unit_rate,billed_days=days_due where id=rid;
when op='checkout' and r.state='active' and r.price is not null then update rentals set state='closed',checked_out=now() where id=rid;
when op='cancel' and r.state='reserved' then update rentals set state='cancelled' where id=rid;
when op='payment' and r.state<>'cancelled' and (r.price is not null or p->>'advance'='yes') and amt>0 then
if amt='NaN'::numeric or amt<>(p->>'amount')::numeric then raise exception 'Enter an amount to the cent.'; end if;
period_num:=coalesce((p->>'billingMonth')::int,1);
if period_num<1 or period_num>greatest(1,jsonb_array_length(r.months)) then raise exception 'Select an existing invoice.'; end if;
if jsonb_array_length(r.months)>0 then
  period_amount:=(r.months->(period_num-1)->>'amount')::numeric;
  if amt+(select coalesce(sum(amount),0) from payments where rental=rid and billing_month=period_num)>period_amount then
    raise exception 'Payment exceeds this monthly invoice balance.';
  end if;
end if;
if amt+(select coalesce(sum(amount),0) from payments where rental=rid)>r.price then raise exception 'Payment exceeds balance';end if;
insert into payments(is_advance,rental,billing_month,amount,method,employee,note,kind) values(coalesce(p->>'advance'='yes',false),rid,period_num,amt,p->>'method',actor,p->>'note',op) returning id into new_id;
when op in ('correction','refund') and amt>0 then
select * into strict pay from payments where id=(p->>'original')::int and amount>0;
if amt>pay.amount+(select coalesce(sum(amount),0) from payments where original=pay.id) then raise exception 'Amount exceeds remaining receipt';end if;
insert into payments(rental,billing_month,amount,method,employee,note,original,kind) values(pay.rental,pay.billing_month,-amt,pay.method,actor,reason,pay.id,op) returning id into new_id;
when op='expense' then
insert into expenses(amount,day,category,description,employee,receipt) values(amt,(p->>'day')::date,p->>'category',p->>'description',actor,p->>'receipt') returning id into new_id;
else raise exception 'Invalid action or amount. Refresh and check dates and status.';
end case;
if op in ('reserve','walk','details') then
  if exists(select from customers where id=cid and company) then
    if nullif(trim(p->>'bookingName'),'') is null and (op<>'details' or cid<>r.customer or p ? 'bookingName') then
      raise exception 'Enter the person’s name for this company reservation.';
    end if;
    update rentals set booking_name=coalesce(nullif(trim(p->>'bookingName'),''),booking_name),
      company_name=null where id=rid;
  else
    update rentals set booking_name=null,
      company_name=case when p ? 'companyName' then nullif(trim(p->>'companyName'),'')
        when op='details' and cid=r.customer then company_name else null end
      where id=rid;
  end if;
end if;
if is_lease then
  update rentals set lease_type='term' where id=rid;
end if;
if op in ('reserve','walk','price','reschedule','details') and rid is not null then
  update rentals set monthly_start=case when rate_plan='monthly' then
    case when op='reschedule' and state='reserved' then (arrival at time zone lot_zone)::date
    else coalesce(monthly_start,(coalesce(checked_in,arrival) at time zone lot_zone)::date) end
    else null end
  where id=rid and (rate_plan='monthly' or monthly_start is not null);
end if;
if op in ('reserve','walk') and p ? 'waitId' then
  update desk_items set closed_at=now(),closed_by=actor,rental=rid
  where id=(p->>'waitId')::int and closed_at is null and kind='wait' returning id into new_id;
  if not found then raise exception 'This waiting request has already been handled. No booking was saved.'; end if;
end if;
if op in ('extend','move') and finish is not null and r.daily_rate is not null then
  days_due := greatest(r.billed_days,case when last_day is not null
    then last_day-(r.rate_start at time zone lot_zone)::date
    else ceil(extract(epoch from (finish-r.rate_start))/86400)::int end);
  update rentals set billed_days=days_due,price=days_due*r.daily_rate where id=rid;
end if;
-- Capture only profiles linked at the moment of correction. Later bookings
-- must not inherit a customer's earlier profile history.
if op in ('authorize','revokeDriver') then
  select to_jsonb(c) into saved from contacts c where id=new_id;
  select jsonb_agg(id) into affected from rentals where driver=new_id;
elsif op='editProfile' then
  select to_jsonb(c) into saved from customers c where c.id=cid;
  select jsonb_agg(id) into affected from rentals where customer=cid;
elsif op='editVehicle' then
  select to_jsonb(v) into saved from vehicles v where v.id=vid;
  select jsonb_agg(id) into affected from rentals where vehicle=vid;
elsif op in ('reserve','walk','checkin','checkout','noShow','cancel','reschedule','extend','move','price','details','renew','endLease') then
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
