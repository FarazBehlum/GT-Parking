alter table public.contacts add column if not exists person_id int references public.customers(id);
create index if not exists contacts_person_id_idx on public.contacts(person_id) where person_id is not null;

-- Called only inside parking, after the session, lot lock and role checks.
create or replace function gt_internal.customer_merge(op text,p jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  actor uuid:=auth.uid();
  staff text;
  keep_id int:=(p->>'keep')::int;
  source_id int:=(p->>'source')::int;
  dest public.customers;
  src public.customers;
  result public.customers;
  snapshot jsonb;
  preview jsonb;
  version text;
  why text:=btrim(p->>'reason');
  links bigint[];
  ids int[];
  contact_id int;
  authorized_driver boolean;
  driver_confirmed boolean:=coalesce(p->>'confirmed'='on',false);
  old_stay public.rentals;
  new_stay public.rentals;
  vehicle_map jsonb:='{}';
  truck public.vehicles;
  truck_id int;
begin
  select name into staff from public.employees where id=actor and role in ('admin','manager');
  if not found then raise exception 'Only admins and managers can link or merge customers.'; end if;
  if keep_id=source_id then raise exception 'Choose two different profiles.'; end if;
  perform id from public.customers where id in (keep_id,source_id) order by id for update;
  select * into dest from public.customers where id=keep_id;
  select * into src from public.customers where id=source_id;
  if dest.id is null or src.id is null then raise exception 'Profile no longer available. Refresh customers.'; end if;
  if op in ('addToCompany','previewTransfer','transferStays') then
    if dest.company is not true or src.company is true then raise exception 'Choose an individual and a company.'; end if;
    if md5(to_jsonb(src)::text) is distinct from p->>'personRevision' or
       md5(to_jsonb(dest)::text) is distinct from p->>'companyRevision' then
      raise exception 'Profile changed. Refresh and try again.';
    end if;
    select id,authorized into contact_id,authorized_driver from public.contacts
      where customer=keep_id and person_id=source_id order by authorized desc,id limit 1;
    if op='addToCompany' and contact_id is not null then
      raise exception 'Already linked to this company.';
    end if;
    if op<>'addToCompany' then
      ids:=string_to_array(p->>'stays',',')::int[];
      if coalesce(cardinality(ids),0)=0 or
         (select count(*) from public.rentals where id=any(ids) and customer=source_id)<>cardinality(ids)
        then raise exception 'Choose current personal stays only.'; end if;
      if exists(select from public.rentals a join public.rentals b on b.group_id=a.group_id
          where a.id=any(ids) and not b.id=any(ids))
        then raise exception 'Select the entire group to keep group billing together.'; end if;
      if not (driver_confirmed or coalesce(authorized_driver,false)) and
          exists(select from public.rentals where id=any(ids) and state='active')
        then raise exception 'Confirm driver authorization with the company for active stays.'; end if;
      select array_agg(id order by id) into links from public.document_links
        where rental=any(ids) and revoked is null and expires>now();
      select jsonb_build_object('company',dest,'person',src,'links',links,
        'contact',contact_id,'authorized',authorized_driver,'confirmation',driver_confirmed,
        'stays',(select jsonb_agg(r order by id) from public.rentals r where id=any(ids)),
        'vehicles',(select jsonb_agg(v order by id) from public.vehicles v where customer=source_id),
        'payments',(select jsonb_agg(jsonb_build_array(id,amount,kind,rental) order by id) from public.payments where rental=any(ids)))
        into snapshot;
      version:=md5(snapshot::text);
      if op='previewTransfer' then
        return jsonb_build_object('version',version,'links',coalesce(cardinality(links),0),
          'net',(select coalesce(sum(amount),0) from public.payments where rental=any(ids)),
          'count',(select count(*) from public.payments where rental=any(ids)));
      end if;
      if version is distinct from p->>'version' then raise exception 'Selection changed. Preview again.'; end if;
      if coalesce(length(why),0) not between 3 and 300 or p->>'confirm' is distinct from keep_id::text then
        raise exception 'Confirm the company ID and give a reason.';
      end if;
    end if;
    if contact_id is null then
      insert into public.contacts(customer,person_id,name,phone,email,authorized)
        values(keep_id,source_id,src.name,src.phone,src.email,driver_confirmed) returning id into contact_id;
      insert into public.events(employee,action,details) values(actor,'addToCompany',jsonb_build_object(
        'customer',keep_id,'person',source_id,'actorName',staff,
        'reason',src.name||' (#'||source_id||') added to '||dest.name||' (#'||keep_id||') as '||
          case when driver_confirmed then 'authorized driver' else 'contact' end));
    elsif driver_confirmed and not authorized_driver then
      update public.contacts set authorized=true where id=contact_id;
      insert into public.events(employee,action,details) values(actor,'authorize',jsonb_build_object(
        'customer',keep_id,'actorName',staff,'record',contact_id,'after',(select to_jsonb(c) from public.contacts c where id=contact_id)));
    end if;
    if op='transferStays' then
      update public.document_links set revoked=now(),revoked_by=actor where id=any(links);
      -- Use one company vehicle per selected personal vehicle. Do not expose private vehicle notes.
      for truck in select * from public.vehicles where customer=source_id and id in
         (select vehicle from public.rentals where id=any(ids)) loop
        insert into public.vehicles(customer,plate,trailer,unit) values(keep_id,truck.plate,truck.trailer,truck.unit) returning id into truck_id;
        vehicle_map:=vehicle_map||jsonb_build_object(truck.id::text,truck_id);
      end loop;
      for old_stay in select * from public.rentals where id=any(ids) order by id loop
        update public.rentals set customer=keep_id,vehicle=(vehicle_map->>old_stay.vehicle::text)::int,
          driver=case when old_stay.checked_in is not null then contact_id end,
          booking_name=src.name,company_name=null where id=old_stay.id returning * into new_stay;
        update public.lot_cases set customer=keep_id where rental=old_stay.id and customer=source_id;
        insert into public.events(employee,action,details) values(actor,'details',jsonb_build_object(
          'customer',keep_id,'rental',old_stay.id,'actorName',staff,'before',old_stay,'after',new_stay,
          'input',jsonb_build_object('reason',why)));
      end loop;
      insert into public.events(employee,action,details) values(actor,op,jsonb_build_object(
        'customer',keep_id,'person',source_id,'actorName',staff,'links',links,'stays',ids,
        'reason','Stays '||array_to_string(ids,', ')||' transferred from #'||source_id||' to '||dest.name||' (#'||keep_id||') - '||why));
    end if;
    return jsonb_build_object('customer',keep_id);
  end if;
  if coalesce(dest.company,false)<>coalesce(src.company,false) then
    raise exception 'Only merge profiles of the same type.';
  end if;
  select array_agg(l.id order by l.id) into links from public.document_links l
    join public.rentals r on r.id=l.rental
    where r.customer in (keep_id,source_id) and l.revoked is null and l.expires>now();
  select jsonb_build_object(
    'kept',dest,'source',src,'links',links,
    'vehicles',(select jsonb_agg(v order by v.id) from public.vehicles v where v.customer in (keep_id,source_id)),
    'contacts',(select jsonb_agg(c order by c.id) from public.contacts c where c.customer in (keep_id,source_id) or c.person_id in (keep_id,source_id)),
    'stays',(select jsonb_agg(jsonb_build_array(r.id,r.customer,r.state,r.driver,r.vehicle) order by r.id) from public.rentals r where r.customer in (keep_id,source_id)),
    'cases',(select jsonb_agg(id order by id) from public.lot_cases where customer=source_id)
  ) into snapshot;
  version:=md5(snapshot::text);
  result:=dest;
  result.phone:=coalesce(nullif(btrim(dest.phone),''),src.phone);
  result.email:=coalesce(nullif(btrim(dest.email),''),src.email);
  result.billing_address:=coalesce(nullif(btrim(dest.billing_address),''),src.billing_address);
  result.notes:=nullif(concat_ws(E'\n',nullif(dest.notes,''),nullif(src.notes,''),
    case when src.name<>dest.name then 'Previous name: '||src.name end,
    case when nullif(src.phone,'')<>result.phone then 'Other phone: '||src.phone end,
    case when nullif(src.email,'')<>result.email then 'Other email: '||src.email end,
    case when nullif(src.billing_address,'')<>result.billing_address then 'Other billing address: '||src.billing_address end),'');
  preview:=jsonb_build_object('version',version,'kept',dest,'source',src,'result',result,
    'links',coalesce(cardinality(links),0),
    'vehicles',(select count(*) from public.vehicles where customer=source_id),
    'contacts',(select count(*) from public.contacts where customer=source_id),
    'authorized',(select count(*) from public.contacts where customer=source_id and authorized),
    'stays',(select count(*) from public.rentals where customer=source_id),
    'cases',(select count(*) from public.lot_cases where customer=source_id));
  if op='previewMerge' then return preview; end if;
  if op is distinct from 'mergeCustomers' or version is distinct from p->>'version' then
    raise exception 'Profiles or linked records changed. Preview again.';
  end if;
  if coalesce(length(why),0) not between 3 and 300 or p->>'confirm' is distinct from source_id::text then
    raise exception 'Confirm the duplicate ID and give a reason.';
  end if;
  update public.document_links set revoked=now(),revoked_by=actor where id=any(links);
  update public.customers set phone=result.phone,email=result.email,billing_address=result.billing_address,
    notes=result.notes where id=keep_id;
  -- The composite vehicle FK must see both sides move in the same statement.
  with moved as (update public.vehicles set customer=keep_id where customer=source_id returning id)
    update public.rentals set customer=keep_id where customer=source_id;
  update public.contacts set customer=keep_id where customer=source_id;
  update public.contacts set person_id=keep_id where person_id=source_id;
  update public.lot_cases set customer=keep_id where customer=source_id;
  delete from public.customers where id=source_id;
  insert into public.events(employee,action,details) values(actor,op,
    jsonb_build_object('actorName',staff,'customer',keep_id,'source',source_id,
      'before',dest,'after',result,'reason',why,'snapshot',snapshot));
  return jsonb_build_object('customer',keep_id);
end $$;
revoke all on function gt_internal.customer_merge(text,jsonb) from public,anon,authenticated;

do $patch$
declare
  body text:=pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  marker text:=$m$if op='history' then$m$;
  hook text:=$h$if op='editProfile' and ((p->>'company'='on' and exists(select from public.contacts where person_id=cid)) or (p->>'company'='off' and exists(select from public.contacts where customer=cid and person_id is not null))) then raise exception 'Linked profiles must keep their account type.'; end if;
  if op in ('previewMerge','mergeCustomers','addToCompany','previewTransfer','transferStays') then
    return gt_internal.customer_merge(op,p);
  end if;
  $h$;
begin
  if strpos(body,hook)=0 then
    if strpos(body,marker)=0 then raise exception 'Missing customer operation anchor'; end if;
    execute replace(body,marker,hook||marker);
  end if;
end $patch$;

-- Hosted history uses the same query as the private trial. The demo uses the SQL file directly.
do $history$
begin
 if to_regprocedure('gt_internal.customer_history(integer)') is not null then
 execute $ddl$
 create or replace function gt_internal.customer_history(customer_id integer) returns jsonb
 language plpgsql security definer set search_path='' as $fn$
 begin
   perform gt_internal.employee_session('check');
   return (
select coalesce(jsonb_agg(jsonb_build_object(
  'id', e.id, 'at', e.created, 'action', e.action,
  'actor', coalesce(nullif(e.details->>'actorName',''), staff.name, 'Employee'),
  'before', e.details->'before', 'after', e.details->'after',
  'reason',case when e.action='mergeCustomers' then 'Merged #'||(e.details->>'source')||' into #'||(e.details->>'customer')||' - '||(e.details->>'reason') else e.details->>'reason' end,
  'legacy', not (e.details ? 'actorName')
) order by e.created desc, e.id desc), '[]'::jsonb) as data
from public.events e
left join public.employees staff on staff.id=e.employee
where e.action in ('editProfile','mergeCustomers','addToCompany','transferStays') and exists (
  with recursive profiles(id) as (
    select $1::integer::text
    union
    select m.details->>'source' from public.events m join profiles p on m.details->>'customer'=p.id
      where m.action='mergeCustomers'
  )
  select from profiles where id=e.details->>'customer' or (e.action in ('addToCompany','transferStays') and id=e.details->>'person')
)
  and exists(select from public.customers c where c.id=$1)
  and exists(select from public.employees a where a.id=auth.uid() and a.role in ('admin','manager','staff'))
   );
 end $fn$;
 $ddl$;
 end if;
end $history$;
