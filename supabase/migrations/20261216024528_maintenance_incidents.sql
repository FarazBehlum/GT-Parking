create table if not exists public.lot_cases (
  id serial primary key,
  kind text not null check(kind in ('Incident','Maintenance')),
  occurred date not null,
  space int references public.spaces(id),
  area text,
  rental int references public.rentals(id),
  customer int references public.customers(id),
  inspection int references public.inspection_checks(id),
  parent int references public.lot_cases(id),
  title text not null check(length(title) between 1 and 100),
  urgent boolean not null,
  check ((space is null) <> (area is null))
);
create table if not exists public.case_updates (
  id serial primary key,
  report int not null references public.lot_cases(id),
  created timestamptz not null default clock_timestamp(),
  actor uuid not null references public.employees(id),
  status text not null check(status in ('Open','In progress','Awaiting check','Resolved')),
  note text not null check(length(note) between 1 and 1500),
  assigned uuid references public.employees(id),
  due date,
  photo text,
  action text
);
create index if not exists updates_by_case on public.case_updates(report,id desc);
alter table public.lot_cases enable row level security;
alter table public.case_updates enable row level security;
revoke all on public.lot_cases,public.case_updates from public,anon,authenticated;
alter table public.spaces add column if not exists repair int references public.lot_cases(id);
-- A map unblock cannot bypass a pending repair verification.
alter table public.spaces drop constraint if exists repair_hold;
alter table public.spaces add constraint repair_hold check(repair is null or blocked is not null);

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
  if not exists(select from public.employees where id=actor_id and role in ('admin','staff')) then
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
  perform id from public.spaces where id=1 for update;
  if details is null then raise exception 'Enter a description or resolution.'; end if;
  if worker is not null and not exists(select from public.employees where id=worker and role in ('admin','staff')) then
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
