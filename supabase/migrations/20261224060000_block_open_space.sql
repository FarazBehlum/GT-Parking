-- Let staff block a space that is open now but reserved for a later day.
-- A parked truck, a stay due today or an online payment in progress still stops it.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  old_rule text := $old$if exists(select from rentals where space=sid and state in ('active','reserved') and (lease_type is null or departure>now())) then raise exception 'Move or cancel assignments first';end if;$old$;
  new_rule text := $new$if exists(select from rentals where space=sid and state in ('active','reserved') and (lease_type is null or departure>now())
  and (state='active' or arrival<(today+1)::timestamp at time zone lot_zone)) then raise exception 'This space is in use or due today. Move or cancel that stay first.';end if;
if exists(select from gt_internal.online_bookings where space=sid and state='pending' and expires>now()) then raise exception 'A customer is paying for this space online. Try again in 15 minutes.';end if;$new$;
begin
  if strpos(body,new_rule)>0 then return; end if;
  if (length(body)-length(replace(body,old_rule,'')))/length(old_rule)<>1 then
    raise exception 'Unexpected block rule';
  end if;
  execute replace(body,old_rule,new_rule);
end
$migration$;
