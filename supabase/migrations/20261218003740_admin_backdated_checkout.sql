-- Extend the locked stay update. Keep normal checkout and its audit path intact.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  anchor text := 'when op=''checkout'' and r.state=''active'' and r.price is not null then';
begin
  if strpos(body,'backdate') > 0 or array_length(string_to_array(body,anchor),1) <> 2 then
    raise exception 'Review the checkout implementation before migrating';
  end if;
  execute replace(body,anchor,$new$
when op='backdate' then
  declare actual timestamptz;
  begin
    if access_role is distinct from 'admin' then raise exception 'Admin required'; end if;
    if r.state is distinct from 'active' or r.checked_in is null or r.price is null
       or r.lease_type is not null or r.rate_plan='monthly' or r.monthly_start is not null then
      raise exception 'Choose an active, priced daily or fixed stay.';
    end if;
    if reason is null or reason !~ '[^[:space:]]' or length(reason)>500 then
      raise exception 'Enter a reason of up to 500 characters.';
    end if;
    if coalesce(p->>'actualCheckout','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
      raise exception 'Enter the actual departure date and time.';
    end if;
    actual := (p->>'actualCheckout')::timestamptz;
    if actual <= r.checked_in or actual >= now() then
      raise exception 'Departure must be after check-in and in the past.';
    end if;
    days_due := gt_internal.extra_days(r,actual);
    if p->>'revision' is distinct from md5(previous::text)
       or (p->>'confirmExtraDays')::int is distinct from days_due
       or (p->>'lastReceipt')::int is distinct from (select coalesce(max(id),0) from payments where rental=rid)
       or p->>'confirmBackdate' is distinct from 'yes' then
      raise exception 'Stay or payment changed. Reopen the stay and confirm the preview.';
    end if;
    update rentals set state='closed',checked_out=actual,
      billed_days=case when days_due>0 then billed_days+days_due else billed_days end,
      price=case when days_due>0 then price+days_due*daily_rate else price end
    where id=rid;
    -- Use checkout for existing history, timeline and reporting consumers.
    op := 'checkout';
  end;
$new$ || anchor);
end $migration$;