-- The date-only quote is a minimum. Count elapsed time from actual entry,
-- even after a move, an extension, or a daylight-saving transition.
create function gt_internal.extra_days(stay public.rentals, at_time timestamptz)
returns integer language sql immutable set search_path = '' as $$
  select case when stay.state='active' and stay.rate_plan in ('standard','credit')
    and stay.daily_rate>0 and stay.checked_in is not null and stay.billed_days>=1
    and stay.price is not null and stay.lease_type is null
    then greatest(0,ceil(extract(epoch from (at_time-stay.checked_in))/86400)::int-stay.billed_days)
    else 0 end
$$;
revoke all on function gt_internal.extra_days(public.rentals,timestamptz) from public,anon,authenticated;

-- Keep the existing locked checkout and its before/after audit snapshots.
-- Fail installation if either insertion point differs from the reviewed RPC.
do $migration$
declare
  original text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  read_anchor text := 'to_jsonb(b) || case when b.lease_type is not null';
  close_anchor text := 'when op=''checkout'' and r.state=''active'' and r.price is not null then update rentals set state=''closed'',checked_out=now() where id=rid;';
begin
  if array_length(string_to_array(original, read_anchor),1)<>2
     or array_length(string_to_array(original, close_anchor),1)<>2 then
    raise exception 'Review the pricing and checkout implementation before migrating';
  end if;
  original := replace(original,read_anchor,
    'to_jsonb(b) || jsonb_build_object(''extra_days'',gt_internal.extra_days(b,now())) || case when b.lease_type is not null');
  execute replace(original,close_anchor,$body$when op='checkout' and r.state='active' and r.price is not null then
    days_due := gt_internal.extra_days(r,now());
    if days_due>0 or p ? 'confirmExtraDays' then
      if (p->>'confirmExtraDays')::int is distinct from days_due
         or p->>'revision' is distinct from md5(previous::text) then
        raise exception 'Review the current extra days and confirm the charge before checking out.';
      end if;
    end if;
    update rentals set state='closed',checked_out=now(),
      billed_days=case when days_due>0 then billed_days+days_due else billed_days end,
      price=case when days_due>0 then price+days_due*daily_rate else price end
    where id=rid;
  $body$);
end $migration$;
