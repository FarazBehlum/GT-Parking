-- Removes the payment receiver's access from the staff database. Stop the service
-- first. Run in one transaction with the owner's approval.
-- It refuses to run once payment history exists. In that case keep the history and
-- only stop the login: alter role gt_payment_receiver nologin;
set local lock_timeout = '3s';
do $guard$
begin
  if current_setting('lock_timeout') <> '3s' then
    raise exception 'Run inside a transaction';
  end if;
end
$guard$;
set local role gt_receiver_owner;
lock table gt_receiver.square_events, gt_receiver.square_payment_orders in access exclusive mode;
do $guard$
begin
  if exists(select 1 from gt_receiver.square_events)
     or exists(select 1 from gt_receiver.square_payment_orders) then
    raise exception 'Payment history exists. Keep it and disable the login instead';
  end if;
end
$guard$;
drop function gt_receiver.record_payment(text,text,text,text,text,boolean,integer,text,timestamptz,integer);
drop table gt_receiver.square_events, gt_receiver.square_payment_orders;
drop schema gt_receiver;
reset role;
drop policy receiver_match on gt_internal.online_bookings;
drop policy receiver_extra on gt_internal.online_extra_payments;
revoke select(token,order_id,payment_id) on gt_internal.online_bookings from gt_receiver_owner;
revoke select(token,payment_id) on gt_internal.online_extra_payments from gt_receiver_owner;
revoke execute on function gt_internal.online_booking(text,jsonb) from gt_receiver_owner;
revoke usage on schema gt_internal from gt_receiver_owner;
drop role gt_payment_receiver;
drop role gt_receiver_owner;
