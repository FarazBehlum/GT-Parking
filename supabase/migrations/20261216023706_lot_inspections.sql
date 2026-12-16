-- One shared round, with immutable observations and a separate resolution trail.
create table if not exists public.inspection_rounds (
  id serial primary key,
  started timestamptz not null default now(),
  inspector uuid not null references public.employees(id),
  finished timestamptz,
  finisher uuid references public.employees(id),
  finish_note text
);
create unique index if not exists inspection_open on public.inspection_rounds ((true)) where finished is null;
create table if not exists public.inspection_checks (
  id serial primary key,
  round_id int not null references public.inspection_rounds(id),
  space int not null references public.spaces(id),
  inspector uuid not null references public.employees(id),
  recorded timestamptz not null default now(),
  expected jsonb not null,
  observation text not null,
  source text not null check(source in ('Lot walk','Camera')),
  identifier text,
  note text,
  photo text,
  flagged boolean not null,
  resolution text,
  resolved timestamptz,
  resolver uuid references public.employees(id),
  unique(round_id,space)
);
create index if not exists inspection_unresolved on public.inspection_checks(id) where flagged and resolved is null;
alter table public.inspection_rounds enable row level security;
alter table public.inspection_checks enable row level security;
revoke all on public.inspection_rounds, public.inspection_checks from public,anon,authenticated;

-- Staff see a current assignment or today's pending arrival. Later bookings do not imply occupancy.
create or replace view public.inspection_expected with (security_invoker=true) as
select s.id as space, jsonb_strip_nulls(jsonb_build_object(
  'status',case when r.lease_type='term' then 'Leased'
    when r.state='active' then 'Checked in' when s.blocked is not null then 'Blocked'
    when r.id is not null then 'Reserved' else 'No current assignment' end,
  'rental',r.id,'plate',v.plate,'unit',v.unit,'trailer',v.trailer,'blocked',s.blocked
)) as expected
from public.spaces s left join lateral (
  select a.* from public.rentals a where a.space=s.id and
    (a.state='active' or (a.state='reserved' and
      (a.arrival at time zone 'America/New_York')::date <= (now() at time zone 'America/New_York')::date
      and (a.lease_type is null or a.departure>now())))
  order by (a.state='active') desc,(a.lease_type is not null) desc,a.arrival desc,a.id desc limit 1
) r on true left join public.vehicles v on v.id=r.vehicle;
revoke all on public.inspection_expected from public,anon,authenticated;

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
  if not exists(select from public.employees where id=actor and role in ('staff','admin')) then
    raise exception 'Employee access required';
  end if;
  if op='inspectionPhoto' then
    return (select to_jsonb(photo) from public.inspection_checks where id=(p->>'id')::int);
  end if;
  if op<>'inspectionRead' then
    perform id from public.spaces where id=1 for update;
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
