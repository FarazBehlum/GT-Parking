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
