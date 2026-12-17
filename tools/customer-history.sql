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
