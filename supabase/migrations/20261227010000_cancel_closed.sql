-- Reuse the reason, stale revision check, audit event and receipt handling.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  old_rule text := $old$when op='cancel' and r.state='reserved' then update rentals set state='cancelled' where id=rid;$old$;
  new_rule text := $new$when op='cancel' and r.state in ('reserved','closed') then
  if r.state='closed' and coalesce(access_role,'') not in ('admin','manager') then
    raise exception 'Only managers and admins can cancel a closed stay.';
  end if;
  update rentals set state='cancelled' where id=rid;$new$;
begin
  if strpos(body,new_rule)>0 then return; end if;
  if strpos(body,old_rule)=0 then raise exception 'Unexpected cancellation rule'; end if;
  execute replace(body,old_rule,new_rule);
end
$migration$;
