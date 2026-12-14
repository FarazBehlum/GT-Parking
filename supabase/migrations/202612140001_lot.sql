create table employees(id uuid primary key references auth.users, name text not null, role text not null check(role in ('admin','staff','disabled')));
create table spaces(id int primary key check(id between 1 and 130), x numeric not null check(x between 0.03 and .97), y numeric not null check(y between .015 and .985), angle int default 0 check(angle between -180 and 180), blocked text);
-- Approximate marker centers digitized from the preliminary lot sketch.
insert into spaces(id,x,y)
select n, (case when n<=38 then 352-7.3*(n-1) when n<=62 then 634+.61*(n-39) when n<=88 then 776+2.32*(n-63) when n<=104 then 1094+8.4*(n-89) when n<=112 then 396+(n-105)*60 when n<=116 then 955+5*(n-113) else 1328+9.1*(n-117) end)/1520.0,
(case when n<=38 then 84+(n-1)*34.25 when n<=62 then 170+(n-39)*31 when n<=88 then 134+(n-63)*31.8 when n<=104 then 60+(n-89)*31.6 when n<=112 then 1310 when n<=116 then 1260+(n-113)*42 else 906+(n-117)*39 end)/1480.0
from generate_series(1,130) n;
create table customers(id serial primary key, name text not null check(trim(name)<>''), company boolean default false, phone text,email text,notes text);
create table contacts(id serial primary key,customer int not null references customers,name text not null check(trim(name)<>''),phone text,email text);
create table vehicles(id serial primary key,customer int not null references customers,plate text,trailer text,unit text,notes text,unique(customer,id),check(coalesce(nullif(trim(plate),''),nullif(trim(unit),''),nullif(trim(trailer),'')) is not null));
create table rentals(id serial primary key,customer int not null references customers, vehicle int,space int not null references spaces,
arrival timestamptz not null,departure timestamptz, checked_in timestamptz,checked_out timestamptz,
state text not null check(state in ('reserved','active','closed','cancelled')),
price numeric(12,2) check(price>=0), terms text not null check(terms in ('advance','departure')),notes text,
foreign key(customer,vehicle) references vehicles(customer,id),check(departure>arrival),
exclude using gist(int4range(space,space,'[]') with &&,tstzrange(arrival,departure,'[)') with &&) where(state in ('reserved','active')));
create unique index one_parked on rentals(space) where state='active';
create unique index one_vehicle on rentals(vehicle) where state='active';
create table payments(id serial primary key,rental int not null references rentals,amount numeric(12,2) not null check(amount<>0),method text not null check(method in ('Cash','Zelle','Square')),created timestamptz default now(),employee uuid not null references employees,note text,original int references payments,kind text not null check(kind in ('payment','refund','correction')));
create table expenses(id serial primary key,amount numeric(12,2) not null check(amount>0),day date not null,category text not null check(trim(category)<>''),description text not null check(trim(description)<>''),employee uuid not null references employees,receipt text check(length(receipt)<=1400000 and receipt like 'data:image/%'));
create table events(id serial primary key,created timestamptz default now(), employee uuid not null references employees,action text not null,details jsonb not null);
do $$ declare t text; begin
foreach t in array array['employees','spaces','customers','contacts','vehicles','rentals','payments','expenses','events'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon, authenticated',t);
end loop; end $$;

-- Only this employee-checked function can access the protected tables from the app.
create function public.parking(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
actor uuid:=auth.uid(); access_role text; rid int:=(p->>'rental')::int;
sid int:=(p->>'space')::int; cid int:=(p->>'customer')::int; vid int:=(p->>'vehicle')::int;
start_at timestamptz; finish timestamptz:=(p->>'departure')::timestamptz;
amt numeric(12,2):=(p->>'amount')::numeric; reason text:=nullif(trim(p->>'reason'),'');
r rentals; pay payments; new_id int; previous jsonb;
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
insert into rentals(customer,vehicle,space,arrival,departure,checked_in,state,price,terms,notes)
values(cid,vid,sid,start_at,finish,case when op='walk' then now() end,case when op='walk' then 'active' else 'reserved' end,(p->>'price')::numeric,p->>'terms',p->>'notes') returning id into rid;
end if;
when op='checkin' and r.state='reserved' and finish is null and r.departure>now() then
update rentals set state='active',arrival=now(),checked_in=now() where id=rid;
when op='move' and r.state in ('active','reserved') then
update rentals set space=sid,arrival=case when state='active' then now() else arrival end,
departure=coalesce(finish,departure) where id=rid;
when op='extend' and r.state in ('active','reserved') and finish>greatest(r.departure,now()) then
update rentals set departure=finish where id=rid;
when op='price' and r.state='active' and r.price is null then
update rentals set price=(p->>'price')::numeric where id=rid;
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
insert into events(employee,action,details) values(actor,op,jsonb_build_object('input',p-'receipt','before',previous,'rental',rid,'customer',cid,'vehicle',vid,'record',new_id));
return jsonb_build_object('rental',rid,'customer',cid,'vehicle',vid,'record',new_id);
exception when exclusion_violation or unique_violation then raise exception 'Space or vehicle already assigned. Refresh and choose another.';
end $$;
revoke all on function parking(text,jsonb) from public,anon;
grant execute on function parking(text,jsonb) to authenticated;
