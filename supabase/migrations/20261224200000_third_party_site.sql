-- Record payments a customer made on another company's site, which pays the lot
-- later. Daily close counts money in hand, so it leaves these receipts out.
-- Existing receipts and saved closes are unchanged.
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('Cash','Zelle','Wire transfer','Square','Third-party site'));

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  close_anchor text := 'where created >= (close_day::timestamp at time zone lot_zone)';
  prior_anchor text := 'not in (''Cash'',''Zelle'',''Wire transfer'',''Square'')';
begin
  -- The local demo replays this migration when reopening an existing database.
  if strpos(body,'Third-party site')>0 then return; end if;
  if array_length(string_to_array(body,close_anchor),1) is distinct from 2
     or array_length(string_to_array(body,prior_anchor),1) is distinct from 2 then
    raise exception 'Review the payment implementation before migrating';
  end if;
  body := replace(body,close_anchor,'where method<>''Third-party site'' and '||substr(close_anchor,7));
  execute replace(body,prior_anchor,'not in (''Cash'',''Zelle'',''Wire transfer'',''Square'',''Third-party site'')');
end
$migration$;
