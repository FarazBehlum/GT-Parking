-- Inspections: mark the remaining open spaces empty in one step.
-- Same function as before, with one added action (inspectionEmpty). The public
-- wrapper, session check and grants from earlier migrations are unchanged
-- (create or replace keeps existing privileges).
create or replace function gt_internal.inspect_lot(op text,p jsonb default '{}') returns jsonb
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
  batch jsonb;
  marked int;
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
  elsif op='inspectionEmpty' then
    -- Marks the listed unchecked spaces empty in one step. Only spaces with no
    -- vehicle on record qualify; checked-in and leased spaces need a look each.
    -- Every listed space must still match what the employee saw, or nothing saves.
    if target is null or target is distinct from current_round then raise exception 'Round closed. Refresh to review.'; end if;
    if p->>'source' is null or p->>'source' not in ('Lot walk','Camera') then raise exception 'Choose Lot walk or Camera.'; end if;
    batch:=(p->>'spaces')::jsonb;
    if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch)=0 then
      raise exception 'Choose spaces to mark empty.';
    end if;
    if exists(select from jsonb_array_elements(batch) x
      where jsonb_typeof(x) is distinct from 'object'
        or x->'expected'->>'status' is null
        or x->'expected'->>'status' not in ('No current assignment','Reserved','Blocked')) then
      raise exception 'Check spaces with a vehicle on record one at a time.';
    end if;
    if (select count(*)<>count(distinct x->>'space') from jsonb_array_elements(batch) x) then
      raise exception 'Each space can be marked once.';
    end if;
    if exists(select from jsonb_array_elements(batch) x
      left join public.inspection_expected e on e.space::text=x->>'space'
      where e.expected is distinct from x->'expected') then
      raise exception 'Assignments changed. Refresh and verify again.';
    end if;
    insert into public.inspection_checks(round_id,space,inspector,source,expected,observation,note,flagged)
      select target,e.space,actor,p->>'source',e.expected,'Empty',
        coalesce(memo,'Marked empty with the other open spaces'),false
      from jsonb_array_elements(batch) x join public.inspection_expected e on e.space::text=x->>'space'
      on conflict(round_id,space) do nothing;
    get diagnostics marked=row_count;
    if marked<>jsonb_array_length(batch) then raise exception 'Progress changed. Refresh to review.'; end if;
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
