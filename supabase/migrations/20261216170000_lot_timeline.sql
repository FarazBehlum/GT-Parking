-- Expose only the placement history needed for full-day lot views.
create index if not exists events_lot_timeline on public.events(created,id)
where action in ('move','block','unblock');

create function gt_internal.lot_timeline() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select from public.employees where id=auth.uid() and role in ('staff','manager','admin')) then
    raise exception 'Employee access required';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'at',created, 'action',action,
      'rental',case when action='move' then details->'rental' end,
      'space',case when action='move' then details->'before'->'space'
                   else details->'input'->'space' end
    ) order by created desc,id desc)
    from public.events where action in ('move','block','unblock')
  ),'[]'::jsonb);
end $$;
revoke all on function gt_internal.lot_timeline() from public,anon;
grant execute on function gt_internal.lot_timeline() to authenticated;

create or replace function public.parking(op text,p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path='' as $$
  select case when op='read' then gt_internal.parking(op,p) ||
    jsonb_build_object('timeline',gt_internal.lot_timeline())
    else gt_internal.parking(op,p) end
$$;
