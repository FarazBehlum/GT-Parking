-- Lets the booking page's cleanup send new-booking alerts. Not an automatic
-- migration, for the same reason as install.sql. Apply after install.sql and the
-- booking_alerts migration, in one transaction, with the owner's approval and a
-- rehearsal on a fresh backup. See docs/online-booking.md#new-booking-alerts.
-- To stop alerts, remove the service's alerts.conf. This can stay in place.
set local lock_timeout = '3s';
set local statement_timeout = '30s';
do $guard$
begin
  if current_setting('lock_timeout') <> '3s' then
    raise exception 'Run inside a transaction';
  end if;
  if to_regprocedure('gt_booking.request(text,jsonb)') is null
     or to_regprocedure('gt_internal.booking_alert(text,jsonb)') is null then
    raise exception 'Install the booking access and the alert migration first';
  end if;
end
$guard$;
grant execute on function gt_internal.booking_alert(text,jsonb) to gt_booking_owner;

set local role gt_booking_owner;
-- Same as install.sql, plus three alert operations that return no customer details.
create or replace function gt_booking.request(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if op is null or op not in ('availability','limited_hold','attach','status',
      'link','release','expired','expire','unreported',
      'alert_due','alert_sent','alert_failed')
    or p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Unsupported booking request' using errcode='22023';
  end if;
  if op in ('alert_due','alert_sent','alert_failed') then
    return gt_internal.booking_alert(op,p);
  end if;
  return gt_internal.online_booking(op,p);
end $$;
reset role;

-- The page must still reach this one function and nothing else.
do $result$
begin
  if has_schema_privilege('gt_booking_web','gt_internal','USAGE')
     or has_function_privilege('gt_booking_web','gt_internal.booking_alert(text,jsonb)','EXECUTE')
     or has_table_privilege('gt_booking_web','gt_internal.booking_alerts','SELECT,INSERT,UPDATE,DELETE')
     or not has_function_privilege('gt_booking_web','gt_booking.request(text,jsonb)','EXECUTE')
     or exists(select 1 from pg_proc p, aclexplode(p.proacl) a
       where p.oid='gt_booking.request(text,jsonb)'::regprocedure and a.grantee=0) then
    raise exception 'Booking roles have unexpected rights';
  end if;
end
$result$;
