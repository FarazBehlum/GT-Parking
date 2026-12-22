-- Isolated booking test project only. Choose a Square-only Eastern day.
-- Keep the one-line result private. Base64 is transport encoding, not secrecy.
with selected(day) as (values (date '2026-12-22')),
fixtures as (
  select b.rental as stay, b.space, b.first_day as arrival,
         b.last_day as departure, b.cents, p.id as receipt, s.day
  from gt_internal.online_bookings b
  join public.rentals r on r.id=b.rental and r.space=b.space
  join public.payments p on p.rental=b.rental and p.employee=b.actor
  cross join selected s
  where b.state='confirmed' and r.state='reserved'
    and p.is_advance and p.method='Square' and p.kind='payment'
    and p.note='Online · '||b.payment_id and p.amount*100=b.cents
    and (p.created at time zone 'America/New_York')::date=s.day
)
select count(*) as bookings, sum(cents) as square_cents,
       replace(encode(convert_to(json_agg(f order by arrival,stay)::text,
                                     'UTF8'),'base64'),E'\n','') as qa_booking_fixtures
from fixtures f;
