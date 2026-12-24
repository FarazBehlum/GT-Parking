-- Removes the booking page's access from the staff database. Stop the booking
-- service first. Run in one transaction with the owner's approval. It removes no
-- reservation, hold or payment.
set local lock_timeout = '3s';
do $guard$
begin
  if current_setting('lock_timeout') <> '3s' then
    raise exception 'Run inside a transaction';
  end if;
end
$guard$;
set local role gt_booking_owner;
drop function gt_booking.request(text,jsonb);
drop schema gt_booking;
reset role;
revoke execute on function gt_internal.online_booking(text,jsonb) from gt_booking_owner;
do $alerts$
begin
  -- Present only if alerts.sql was applied.
  if to_regprocedure('gt_internal.booking_alert(text,jsonb)') is not null then
    revoke execute on function gt_internal.booking_alert(text,jsonb) from gt_booking_owner;
  end if;
end
$alerts$;
revoke usage on schema gt_internal from gt_booking_owner;
drop role gt_booking_web;
drop role gt_booking_owner;
