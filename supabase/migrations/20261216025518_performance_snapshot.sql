-- Use the same employee access and operational snapshot as the dashboard.
-- Only send the assignment fields needed for historical attribution.
create or replace function public.lot_performance(op text, p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  snapshot jsonb;
begin
  if op is distinct from 'performance' then raise exception 'Unknown reporting action'; end if;
  snapshot := public.parking('read','{}'::jsonb);
  return jsonb_build_object(
    'asOf',now(),
    'spaces',snapshot->'spaces',
    'rentals',snapshot->'rentals',
    'payments',snapshot->'payments',
    'expenses',snapshot->'expenses',
    'moves',coalesce((select jsonb_agg(jsonb_build_object(
      'rental',(e.details->>'rental')::int,'at',e.created,
      'previous',(e.details->'before'->>'space')::int)
      order by e.created,e.id) from public.events e
      where e.action='move' and e.details->'before'->>'space' is not null),'[]'::jsonb),
    'receiptSpaces',coalesce((select jsonb_object_agg(e.details->>'record',
      (e.details->'before'->>'space')::int) from public.events e
      where e.action='payment' and e.details->>'record' is not null
        and e.details->'before'->>'space' is not null),'{}'::jsonb)
  );
end $$;
revoke all on function public.lot_performance(text,jsonb) from public,anon;
grant execute on function public.lot_performance(text,jsonb) to authenticated;
