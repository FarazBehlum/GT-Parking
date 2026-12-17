-- Customer corrections remain visible even before the first reservation.
create function gt_internal.customer_history(customer_id integer) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform gt_internal.employee_session('check');
  return (
select coalesce(jsonb_agg(jsonb_build_object(
  'id', e.id, 'at', e.created, 'action', e.action,
  'actor', coalesce(nullif(e.details->>'actorName',''), staff.name, 'Employee'),
  'before', e.details->'before', 'after', e.details->'after',
  'legacy', not (e.details ? 'actorName')
) order by e.created desc, e.id desc), '[]'::jsonb) as data
from public.events e
left join public.employees staff on staff.id=e.employee
where e.action='editProfile' and e.details->>'customer'=$1::integer::text
  and exists(select from public.customers c where c.id=$1)
  and exists(select from public.employees a where a.id=auth.uid() and a.role in ('admin','manager','staff'))
  );
end $$;
create function public.customer_history(customer_id integer) returns jsonb
language sql security invoker set search_path='' as $$
  select gt_internal.customer_history($1)
$$;
revoke all on function public.customer_history(integer), gt_internal.customer_history(integer) from public, anon;
grant execute on function public.customer_history(integer), gt_internal.customer_history(integer) to authenticated;
