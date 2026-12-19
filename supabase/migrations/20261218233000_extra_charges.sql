-- Extra charges: services a customer asks for, added to a stay's invoice with
-- what each one is for. Like discounts, they are signed, append-only entries
-- on the rental. Removing a charge adds a negative entry that points to the
-- original and records why. Payments, invoices, customer links and reports
-- count active charges with the parking charge.

alter table public.rentals add column charges jsonb not null default '[]'
  check (jsonb_typeof(charges) = 'array');

-- Net extra charges on a stay, for one invoice period or for all of them.
create function gt_internal.charge_total(charges jsonb, period integer default null)
returns numeric
language sql immutable
set search_path = ''
as $$
  select coalesce(sum((x->>'amount')::numeric), 0)
  from jsonb_array_elements(coalesce(charges, '[]'::jsonb)) x
  where period is null or (x->>'month')::integer = period
$$;
revoke all on function gt_internal.charge_total(jsonb, integer) from public, anon, authenticated;

do $migration$
declare
  before_body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  parking_body text := pg_get_functiondef('gt_internal.parking(text,jsonb)'::regprocedure);
  link_body text := pg_get_functiondef('gt_links.document(text)'::regprocedure);
  -- Payments may cover parking and extra charges.
  pay_anchor text := ')>r.price then raise exception ''Payment exceeds balance'';';
  month_anchor text := 'and billing_month=period_num)>period_amount then';
  -- Shortening or repricing a stay keeps charges when comparing with payments.
  edit_anchor text := 'if new_price<received then raise exception';
  shorten_anchor text := 'if days_due*r.daily_rate < (select coalesce(sum(amount),0) from payments where rental=rid) then';
  op_anchor text := 'if op in (''discount'',''reverseDiscount'') then';
  history_anchor text := '''discount'',details->''discount'',';
  events_anchor text := 'from events where action in (''discount'',''reverseDiscount'')';
  billed_anchor text := '> coalesce((r.months->(n-1)->>''amount'')::numeric,r.price)';
  link_anchor text := '''discounts'',(select coalesce(jsonb_agg(jsonb_build_object(';
begin
  if strpos(before_body, 'charge_total') > 0
     or strpos(parking_body, 'charge_total') > 0
     or strpos(link_body, 'charges') > 0
     or array_length(string_to_array(before_body, pay_anchor), 1) <> 2
     or array_length(string_to_array(before_body, month_anchor), 1) <> 2
     or array_length(string_to_array(before_body, edit_anchor), 1) <> 2
     or array_length(string_to_array(before_body, shorten_anchor), 1) <> 2
     or array_length(string_to_array(parking_body, op_anchor), 1) <> 2
     or array_length(string_to_array(parking_body, history_anchor), 1) <> 2
     or array_length(string_to_array(parking_body, events_anchor), 1) <> 2
     or array_length(string_to_array(parking_body, billed_anchor), 1) <> 2
     or array_length(string_to_array(link_body, link_anchor), 1) <> 2 then
    raise exception 'Review payment, discount and customer link handling before migrating';
  end if;

  before_body := replace(before_body, pay_anchor,
    ')>r.price+gt_internal.charge_total(r.charges) then raise exception ''Payment exceeds balance'';');
  before_body := replace(before_body, month_anchor,
    'and billing_month=period_num)>period_amount+gt_internal.charge_total(r.charges,period_num) then');
  before_body := replace(before_body, edit_anchor,
    'if new_price+gt_internal.charge_total(r.charges)<received then raise exception');
  execute replace(before_body, shorten_anchor,
    'if days_due*r.daily_rate+gt_internal.charge_total(r.charges) < (select coalesce(sum(amount),0) from payments where rental=rid) then');

  parking_body := replace(parking_body, op_anchor, $new$if op in ('charge','removeCharge') then
    perform id from spaces where id=1 for update;
    select name into staff from employees where id=actor and role in ('staff','manager','admin');
    if not found then raise exception 'Employee access required'; end if;
    select * into r from rentals where id=rid for update;
    if not found or r.state='cancelled' or r.price is null then
      raise exception 'Set the agreed price before adding extra charges.';
    end if;
    if md5(to_jsonb(r)::text) is distinct from p->>'revision' then
      raise exception 'Stay changed. Refresh and review the balance.';
    end if;
    if op='charge' then
      if jsonb_array_length(r.charges) >= 200 then
        raise exception 'This stay has reached the limit of 200 extra charge entries.';
      end if;
      memo := regexp_replace(regexp_replace(coalesce(p->>'description',''),'[[:space:]]+',' ','g'),'^ | $','','g');
      if length(memo) not between 1 and 100 then
        raise exception 'Enter what the charge is for, up to 100 characters.';
      end if;
      period := (p->>'month')::int;
      max_period := greatest(1,jsonb_array_length(r.months));
      if period is null or period not between 1 and max_period then
        raise exception 'Select a valid invoice.';
      end if;
      amount_off := (p->>'amount')::numeric;
      if amount_off is null or amount_off <= 0 or amount_off > 10000 or amount_off <> round(amount_off,2) then
        raise exception 'Enter a charge from $0.01 to $10,000.00 in dollars and cents.';
      end if;
      entry := jsonb_build_object('id',jsonb_array_length(r.charges)+1,'month',period,
        'amount',amount_off,'original',null,'description',memo,'reason',null,
        'actor',staff,'employee',actor,'created',now());
    else
      memo := regexp_replace(coalesce(p->>'reason',''),'^[[:space:]]+|[[:space:]]+$','','g');
      if length(memo) not between 1 and 300 then
        raise exception 'Enter a reason of up to 300 characters.';
      end if;
      target := (p->>'original')::int;
      item := r.charges->(target-1);
      if target is null or target<1 or item is null or (item->>'amount')::numeric <= 0
        or exists(select from jsonb_array_elements(r.charges) x where (x->>'original')::int=target) then
        raise exception 'Choose an active charge.';
      end if;
      amount_off := -(item->>'amount')::numeric;
      period := (item->>'month')::int;
      -- Removing a paid charge would leave payments above the invoice total.
      if coalesce((select sum(amount) from payments where rental=rid and coalesce(billing_month,1)=period),0)
         + greatest((select coalesce(sum((x->>'amount')::numeric),0) from jsonb_array_elements(r.discounts) x
             where (x->>'month')::int=period),0)
         > coalesce((r.months->(period-1)->>'amount')::numeric,r.price)
           + gt_internal.charge_total(r.charges,period) + amount_off then
        raise exception 'Payments on this invoice exceed its total without this charge. Record a refund first.';
      end if;
      entry := jsonb_build_object('id',jsonb_array_length(r.charges)+1,'month',period,
        'amount',amount_off,'original',target,'description',item->>'description','reason',memo,
        'actor',staff,'employee',actor,'created',now());
    end if;
    update rentals set charges=charges||jsonb_build_array(entry) where id=rid;
    insert into events(employee,action,details) values(actor,op,
      jsonb_build_object('rental',rid,'actorName',staff,'charge',entry,
        'input',jsonb_build_object('reason',memo,'space',r.space)));
    response := jsonb_build_object('rental',rid,'charge',entry);
  elsif op in ('discount','reverseDiscount') then$new$);
  parking_body := replace(parking_body, history_anchor,
    '''discount'',details->''discount'',''charge'',details->''charge'',');
  parking_body := replace(parking_body, events_anchor,
    'from events where action in (''discount'',''reverseDiscount'',''charge'',''removeCharge'')');
  execute replace(parking_body, billed_anchor,
    '> coalesce((r.months->(n-1)->>''amount'')::numeric,r.price)+gt_internal.charge_total(r.charges,n)');

  -- Customer links show only active charges and what each one is for.
  execute replace(link_body, link_anchor, $new$'charges',(select coalesce(jsonb_agg(jsonb_build_object(
          'id',x->'id','month',x->'month','amount',x->'amount',
          'description',x->'description','created',x->'created')
          order by (x->>'id')::integer),'[]'::jsonb)
          from jsonb_array_elements(b.charges) x
          where (x->>'amount')::numeric > 0
            and not exists(select from jsonb_array_elements(b.charges) y
              where (y->>'original')::integer = (x->>'id')::integer)),
        $new$ || link_anchor);
end $migration$;
