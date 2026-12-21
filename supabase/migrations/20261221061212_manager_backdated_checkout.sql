-- Only widen the permission on the existing backdate branch. Other admin
-- operations in this function (including employee deletion) stay unchanged.
do $migration$
declare
  body text := replace(pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure), E'\r\n', E'\n');
  branch constant text := $branch$when op='backdate' then
  declare actual timestamptz;
  begin
$branch$;
  old_guard constant text := $old$    if access_role is distinct from 'admin' then raise exception 'Admin required'; end if;$old$;
  new_guard constant text := $new$    if access_role is null or access_role not in ('admin','manager') then
      raise exception 'Admin or manager required for backdated checkout.';
    end if;$new$;
begin
  -- The local demo replays this migration when reopening an existing database.
  if strpos(body, branch || new_guard) > 0 then return; end if;
  if array_length(string_to_array(body, branch || old_guard), 1) is distinct from 2 then
    raise exception 'Review the backdated checkout permission before migrating';
  end if;
  execute replace(body, branch || old_guard, branch || new_guard);
end
$migration$;
