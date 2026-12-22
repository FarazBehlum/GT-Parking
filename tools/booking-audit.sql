-- Run privately with read access to the booking ledger. Aggregate results only.
-- Compare gross USD cents with Square by order, excluding unrelated orders.
with matched as (
  select b.token, b.cents, count(p.rental) as receipts,
    bool_and(p.method='Square' and p.is_advance and p.kind='payment'
      and p.amount*100=b.cents and p.note='Online · '||b.payment_id) as valid
  from gt_internal.online_bookings b
  left join public.payments p on p.rental=b.rental and p.employee=b.actor
  where b.state='confirmed'
  group by b.token
)
select count(*) as confirmed, coalesce(sum(cents),0) as gross_cents,
  count(*) filter (where receipts<>1 or valid is not true) as discrepancies,
  (select count(*) from gt_internal.online_bookings where state='review') as review_orders,
  (select count(*) from gt_internal.online_extra_payments) as extra_payments
from matched;
