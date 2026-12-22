-- Run privately with read access to the booking ledger. Aggregate results only.
-- Compare gross USD cents with Square by order, excluding unrelated orders.
-- A pending row stops holding a space at expiry, even before link cleanup.
with pending as (
  select count(*) filter (where expires>now()) as active_holds,
    count(*) filter (where expires>now() and link_id is not null) as active_links,
    count(*) filter (where expires<=now() and link_id is not null
      and coalesce(cleanup_retry_at,expires)<=now()) as expired_links_due,
    count(*) filter (where expires<=now() and link_id is not null
      and cleanup_retry_at>now()) as expired_links_waiting
  from gt_internal.online_bookings where state='pending'
), matched as (
  select b.token, b.cents, count(p.rental) as receipts,
    bool_and(p.method='Square' and p.is_advance and p.kind='payment'
      and p.amount*100=b.cents and p.note='Online · '||b.payment_id) as valid
  from gt_internal.online_bookings b
  left join public.payments p on p.rental=b.rental and p.employee=b.actor
  where b.state='confirmed'
  group by b.token
), exceptions as (
  select payment_id, rental, 'Review online payment ' as prefix
  from gt_internal.online_bookings where state='review'
  union all
  select payment_id, null, 'Review extra online payment '
  from gt_internal.online_extra_payments
)
select count(*) as confirmed, coalesce(sum(cents),0) as gross_cents,
  count(*) filter (where receipts<>1 or valid is not true) as discrepancies,
  (select count(*) from gt_internal.online_bookings where state='review') as review_orders,
  (select count(*) from gt_internal.online_extra_payments) as extra_payments,
  (select count(*) from exceptions e where exists (
     select from public.desk_items d where d.kind='handover' and d.closed_at is null
       and starts_with(d.note,e.prefix||e.payment_id||' for '))) as open_reviews,
  (select count(*) from gt_internal.online_bookings b
   where b.state='confirmed' and exists (
     select from public.desk_items d where d.kind='handover' and d.closed_at is null
       and starts_with(d.note,'Check Square refund for online payment '||b.payment_id||' on reservation '))) as open_refund_checks,
  (select count(*) from exceptions e
   where e.rental is not null or e.payment_id is null
      or exists (select from public.payments p
                 where p.note='Online · '||e.payment_id)
      or not exists (select from public.desk_items d where d.kind='handover'
                     and starts_with(d.note,e.prefix||e.payment_id||' for '))) as exception_flags,
  (select active_holds from pending) as active_holds,
  (select active_links from pending) as active_links,
  (select expired_links_due from pending) as expired_links_due,
  (select expired_links_waiting from pending) as expired_links_waiting
from matched;
