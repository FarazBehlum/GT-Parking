-- Preserve the approved staff workflows while enforcing supervisory actions in the RPCs.
alter table public.employees drop constraint if exists employees_role_check;
alter table public.employees add constraint employees_role_check check(role in ('admin','manager','staff','disabled'));
alter table public.employees add column if not exists version integer not null default 1;
create index if not exists events_employee_created on public.events(employee,created desc);
create index if not exists events_created on public.events(created desc);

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
-- Recheck the actor after waiting for concurrent staff edits.
if op not in ('read','history','receipt') then
  perform id from spaces where id=1 for update;
end if;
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
  from (select * from events where action<>'employee' order by id desc limit 75) e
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
if op in ('refund','correction') and access_role not in ('admin','manager') then raise exception 'Admin or manager required';end if;
if op in ('layout','employee') and access_role<>'admin' then raise exception 'Admin required'; end if;
-- The lot write lock is already held.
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
  if reason is null or length(reason)>300 then raise exception 'Give a reason of up to 300 characters.';end if;
  if nullif(btrim(p->>'name'),'') is null or length(p->>'name')>90 then raise exception 'Enter an employee name.';end if;
  if p->>'role' is null or p->>'role' not in ('admin','manager','staff','disabled') then raise exception 'Invalid role.'; end if;
  if not exists(select from auth.users where id=(p->>'id')::uuid) then raise exception 'Invite this user in Supabase Auth first.'; end if;
  select to_jsonb(e) into previous from employees e where e.id=(p->>'id')::uuid for update;
  if coalesce((previous->>'version')::integer,0) is distinct from (p->>'version')::integer then
    raise exception 'Employee access changed. Refresh before editing.';
  end if;
  if previous->>'role'=p->>'role' and previous->>'name'=btrim(p->>'name') then raise exception 'No access or name change.'; end if;
  insert into employees(id,name,role) values((p->>'id')::uuid,btrim(p->>'name'),p->>'role')
    on conflict(id) do update set role=excluded.role,name=excluded.name,version=employees.version+1;
  select to_jsonb(e) into saved from employees e where e.id=(p->>'id')::uuid;
  insert into events(employee,action,details) values(actor,op,jsonb_build_object('actorName',(select name from employees where id=actor),
    'before',previous,'after',saved,'input',jsonb_build_object('id',saved->>'id','name',saved->>'name','role',saved->>'role','reason',reason)));
  return jsonb_build_object('version',saved->'version');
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

create or replace function public.inspect_lot(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  current_round int;
  target int:=(p->>'round')::int;
  sid int:=(p->>'space')::int;
  expected_now jsonb;
  seen text:=p->>'seen';
  memo text:=nullif(trim(p->>'note'),'');
  tag text:=nullif(trim(p->>'identifier'),'');
  picture text:=p->>'photo';
  issue boolean;
begin
  if op not in ('inspectionRead','inspectionPhoto') then
    perform id from public.spaces where id=1 for update;
  end if;
  if not exists(select from public.employees where id=actor and role in ('admin','manager','staff')) then
    raise exception 'Employee access required';
  end if;
  if op='inspectionPhoto' then
    return (select to_jsonb(photo) from public.inspection_checks where id=(p->>'id')::int);
  end if;
  select id into current_round from public.inspection_rounds where finished is null;
  if length(memo)>600 or length(tag)>60 then raise exception 'Shorten the note or vehicle number.'; end if;
  if op='inspectionStart' then
    if current_round is not null then raise exception 'An inspection is already open. Refresh to join.'; end if;
    insert into public.inspection_rounds(inspector) values(actor) returning id into current_round;
  elsif op='inspectionResolve' then
    if memo is null then raise exception 'Record how the issue was resolved.'; end if;
    update public.inspection_checks set resolution=memo,resolved=now(),resolver=actor
      where id=(p->>'id')::int and flagged and resolved is null;
    if not found then raise exception 'Issue no longer open. Refresh to review.'; end if;
  elsif op in ('inspectionSave','inspectionFinish') then
    if target is null or target is distinct from current_round then raise exception 'Round closed. Refresh to review.'; end if;
    if op='inspectionFinish' then
      if (select count(*) from public.inspection_checks where round_id=target) is distinct from (p->>'count')::int
        then raise exception 'Progress changed. Refresh to review.'; end if;
      if memo is null and exists(select from public.spaces s where not exists
        (select from public.inspection_checks c where c.round_id=target and c.space=s.id))
        then raise exception 'Explain why some spaces were skipped.'; end if;
      update public.inspection_rounds set finished=now(),finisher=actor,finish_note=memo where id=target;
      current_round:=null;
    else
      select expected into strict expected_now from public.inspection_expected where space=sid;
      if expected_now is distinct from (p->>'expected')::jsonb then raise exception 'Assignment changed. Refresh and verify again.'; end if;
      if seen is null or seen not in ('Empty','Matches','Vehicle present','Wrong vehicle','Wrong space','Needs review') then
        raise exception 'Choose an observation.';
      end if;
      if seen='Matches' and expected_now->>'status' not in ('Checked in','Leased') then raise exception 'Verify this vehicle with the office.'; end if;
      issue:=seen not in ('Empty','Matches');
      if seen='Empty' and expected_now->>'status'='Checked in' then seen:='Temporarily away'; end if;
      if picture is not null and (length(picture)>350000 or picture not like 'data:image/jpeg;base64,/9j/%') then
        raise exception 'Choose a smaller JPEG photo.';
      end if;
      insert into public.inspection_checks(round_id,space,inspector,source,expected,observation,identifier,note,photo,flagged)
        values(target,sid,actor,p->>'source',expected_now,seen,tag,memo,picture,issue)
        on conflict(round_id,space) do nothing;
      if not found then raise exception 'Space already checked. Refresh to review.'; end if;
    end if;
  elsif op<>'inspectionRead' or op is null then raise exception 'Unknown inspection action.';
  end if;
  return jsonb_build_object(
    'active',current_round,
    'spaces',(select jsonb_agg(e order by space) from public.inspection_expected e),
    'rounds',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('count',n.total,'issues',n.issues) order by r.id desc)
      from public.inspection_rounds r cross join lateral
      (select count(*) total,count(*) filter(where flagged) issues from public.inspection_checks where round_id=r.id) n),'[]'),
    'checks',coalesce((select jsonb_agg(c order by c.id desc)
      from (select id,round_id,space,inspector,recorded,expected,observation,source,identifier,note,
        photo is not null as attached,flagged,resolution,resolved,resolver
        from public.inspection_checks where round_id=current_round or round_id=target or (flagged and resolved is null)) c),'[]'));
end $$;
revoke all on function public.inspect_lot(text,jsonb) from public,anon;
grant execute on function public.inspect_lot(text,jsonb) to authenticated;

create or replace function public.lot_reports(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  cid int:=(p->>'id')::int;
  spot int:=(p->>'space')::int;
  stay int:=(p->>'rental')::int;
  person int:=(p->>'customer')::int;
  observation_id int:=(p->>'inspection')::int;
  origin int:=(p->>'parent')::int;
  worker uuid:=(p->>'assigned')::uuid;
  details text:=nullif(btrim(p->>'note'),'');
  image_data text:=p->>'photo';
  next_status text:=p->>'status';
  hold_action text:=p->>'hold';
  record_row public.lot_cases;
  prior public.case_updates;
  business_day date:=(now() at time zone 'America/New_York')::date;
begin
  if op in ('reportCreate','reportUpdate') then
    perform id from public.spaces where id=1 for update;
  end if;
  if not exists(select from public.employees where id=actor_id and role in ('admin','manager','staff')) then
    raise exception 'Employee access required';
  end if;
  if op='reportPhoto' then
    return (select to_jsonb(photo) from public.case_updates where id=cid);
  elsif op='reportRead' then
    return coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object(
      'observation',(select jsonb_build_object('source',i.source,'recorded',i.recorded,'inspector',i.inspector,
        'round',i.round_id,'seen',i.observation,'note',i.note,'identifier',i.identifier,'attached',i.photo is not null)
        from public.inspection_checks i where i.id=c.inspection),
      'held',exists(select from public.spaces where repair=c.id),
      'entries',(select jsonb_agg(u order by u.id desc) from (
        select id,created,actor,status,note,assigned,due,photo is not null as attached,action
        from public.case_updates where report=c.id) u))
      order by c.id desc) from public.lot_cases c),'[]');
  end if;
  if op is null or op not in ('reportCreate','reportUpdate') then raise exception 'Unknown report action.'; end if;
  if details is null then raise exception 'Enter a description or resolution.'; end if;
  if worker is not null and not exists(select from public.employees where id=worker and role in ('admin','manager','staff')) then
    raise exception 'Choose an approved employee.';
  end if;
  if image_data is not null and (length(image_data)>350000 or image_data not like 'data:image/jpeg;base64,/9j/%') then
    raise exception 'Choose a smaller JPEG photo.';
  end if;
  if op='reportCreate' then
    next_status:='Open';
    if (p->>'occurred')::date>business_day then raise exception 'Choose today or an earlier date.'; end if;
    if observation_id is not null and not exists(select from public.inspection_checks
      where id=observation_id and space=spot and (stay is null or (expected->>'rental')::int=stay)) then
      raise exception 'Check the inspection and space.';
    end if;
    if stay is not null then
      select customer into strict person from public.rentals where id=stay;
    end if;
    if origin is not null and (p->>'kind'<>'Maintenance' or not exists(
      select from public.lot_cases where id=origin and kind='Incident')) then raise exception 'Invalid incident link.'; end if;
    insert into public.lot_cases(kind,occurred,space,area,rental,customer,inspection,parent,title,urgent)
    values(p->>'kind',(p->>'occurred')::date,spot,nullif(btrim(p->>'area'),''),stay,person,
      observation_id,origin,btrim(p->>'title'),coalesce(p->>'urgent'='on',false)) returning * into record_row;
    cid:=record_row.id;
  else
    select * into strict record_row from public.lot_cases where id=cid;
    select * into strict prior from public.case_updates where report=cid order by id desc limit 1;
    if prior.id is distinct from (p->>'revision')::int then raise exception 'Report changed. Refresh and review the latest update.'; end if;
    if prior.status='Resolved' and next_status<>'Open' then raise exception 'Reopen this report first.'; end if;
  end if;
  spot:=record_row.space;
  if hold_action='block' then
    if record_row.kind<>'Maintenance' or spot is null or next_status='Resolved' then raise exception 'Select an open repair for a numbered space.'; end if;
    perform public.parking('block',jsonb_build_object('space',spot,'reason','Maintenance #'||cid));
    update public.spaces set repair=cid where id=spot;
  elsif hold_action='release' then
    if next_status is distinct from 'Resolved' or p->>'verified' is distinct from 'on' then
      raise exception 'Verify the repair before reopening.';
    end if;
    update public.spaces set repair=null where id=spot and repair=cid;
    if not found then raise exception 'This repair does not control the space.'; end if;
    perform public.parking('unblock',jsonb_build_object('space',spot));
  elsif hold_action is not null then raise exception 'Invalid space action.';
  end if;
  if next_status='Resolved' and exists(select from public.spaces where repair=cid) then
    raise exception 'Confirm the repair check to reopen this space.';
  end if;
  insert into public.case_updates(report,actor,status,note,assigned,due,photo,action)
    values(cid,actor_id,next_status,details,worker,(p->>'due')::date,image_data,hold_action);
  return jsonb_build_object('id',cid);
end $$;
revoke all on function public.lot_reports(text,jsonb) from public,anon;
grant execute on function public.lot_reports(text,jsonb) to authenticated;

-- Return only the action metadata needed for review, without free-form operational notes or photos.
create or replace function public.team_activity(op text,p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  who uuid:=(p->>'employee')::uuid;
  first_day date:=(p->>'from')::date;
  last_day date:=(p->>'to')::date;
  first_at timestamptz:=first_day::timestamp at time zone 'America/New_York';
  until_at timestamptz:=(last_day+1)::timestamp at time zone 'America/New_York';
  skip_count integer:=coalesce((p->>'offset')::integer,0);
  reviewer text;
begin
  select role into reviewer from public.employees where id=auth.uid();
  if reviewer is null or reviewer not in ('admin','manager') then raise exception 'Supervisor access required'; end if;
  if op is distinct from 'teamActivity' or first_day is null or last_day is null
    or last_day<first_day or last_day-first_day>365 or skip_count<0 then
    raise exception 'Select up to 366 days in chronological order.';
  end if;
  return (
    with log as (
      select 'event-'||e.id as ref,e.created,e.employee,e.action,
        case when e.action='employee' then 'Access'
          when e.action in ('payment','correction','refund','expense') then 'Payments'
          when e.action in ('layout','block','unblock') then 'Lot'
          when e.action in ('customer','editProfile','vehicle','editVehicle','authorize','revokeDriver','contact') then 'Customers'
          else 'Front desk' end as category,
        e.details->>'actorName' as actor_name,
        e.details->>'rental' as rental,
        coalesce(e.details->'after'->>'space',e.details->'input'->>'space',e.details->'before'->>'space') as space,
        case when e.action='employee' then coalesce(nullif(concat_ws(' · ',
          e.details->'before'->>'name',e.details->'before'->>'role'),''),'No prior role recorded')||' → '||
          concat_ws(' · ',e.details->'input'->>'name',e.details->'input'->>'role')
        when e.action in ('payment','refund','correction') then 'Receipt #'||(e.details->>'record')
        when e.action='expense' then 'Expense #'||(e.details->>'record')
        when e.action='move' then 'From space '||(e.details->'before'->>'space')
        end as summary,
        case when e.action='employee' then e.details->'input'->>'reason' end as reason,
        e.details->'input'->>'id' as target
      from public.events e where e.created>=first_at and e.created<until_at
        and (e.action<>'employee' or reviewer='admin')
      union all
      select 'close-'||id,created,employee,'closeDay','Payments',null,null,null,'Business day '||business_day,null,null from public.daily_closes
      union all
      select 'start-'||id,started,inspector,'roundStart','Lot',null,null,null,'Round #'||id,null,null from public.inspection_rounds
      union all
      select 'finish-'||id,finished,finisher,'roundFinish','Lot',null,null,null,'Round #'||id,null,null from public.inspection_rounds
      union all
      select 'check-'||id,recorded,inspector,'inspect','Lot',null,null,space::text,source||' · '||observation,null,null from public.inspection_checks
      union all
      select 'review-'||id,resolved,resolver,'resolve','Lot',null,null,space::text,'Check #'||id,null,null from public.inspection_checks
      union all
      select 'case-'||u.id,u.created,u.actor,'caseUpdate','Lot',null,c.rental::text,c.space::text,
        c.kind||' #'||c.id||' · '||u.status,null,null from public.case_updates u join public.lot_cases c on c.id=u.report
    ), filtered as (
      select l.ref,l.created,l.action,l.category,l.employee,coalesce(l.actor_name,e.name) as actor,
        l.rental,l.space,l.summary,l.reason
      from log l join public.employees e on e.id=l.employee
      where l.created>=first_at and l.created<until_at
        and (who is null or l.employee=who or (l.action='employee' and l.target=who::text))
        and (nullif(p->>'category','') is null or l.category=p->>'category')
    )
    select jsonb_build_object('total',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(f order by created desc,ref desc) from (
        select * from filtered order by created desc,ref desc limit 50 offset skip_count) f),'[]'))
  );
end $$;
revoke all on function public.team_activity(text,jsonb) from public,anon;
grant execute on function public.team_activity(text,jsonb) to authenticated;
