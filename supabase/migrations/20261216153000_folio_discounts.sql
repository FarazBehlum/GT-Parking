-- Discounts are signed, append-only entries on the rental, never receipts.
alter table public.rentals add column discounts jsonb not null default '[]';
alter function gt_internal.parking(text,jsonb) rename to parking_before_discounts;
revoke all on function gt_internal.parking_before_discounts(text,jsonb) from public, anon, authenticated;

create function gt_internal.parking(op text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid := auth.uid();
  staff text;
  rid int := (p->>'rental')::int;
  r rentals;
  response jsonb;
  entry jsonb;
  item jsonb;
  period int;
  amount_off numeric;
  memo text;
  target int;
  max_period int;
begin
  if op in ('discount','reverseDiscount') then
    perform id from spaces where id=1 for update;
    select name into staff from employees where id=actor and role in ('staff','manager','admin');
    if not found then raise exception 'Employee access required'; end if;
    select * into r from rentals where id=rid for update;
    if not found or r.state='cancelled' or r.price is null then
      raise exception 'Choose a priced, non-cancelled stay.';
    end if;
    if md5(to_jsonb(r)::text) is distinct from p->>'revision' then
      raise exception 'Stay changed. Refresh and review the balance.';
    end if;
    memo := regexp_replace(p->>'reason','^[[:space:]]+|[[:space:]]+$','','g');
    if coalesce(length(memo),0) not between 1 and 300 then
      raise exception 'Enter a reason of up to 300 characters.';
    end if;
    if op='discount' then
      period := (p->>'month')::int;
      max_period := greatest(1,jsonb_array_length(r.months));
      if period is null or period not between 1 and max_period then
        raise exception 'Select a valid invoice.';
      end if;
      amount_off := (p->>'amount')::numeric;
      if amount_off is null or amount_off <= 0 or amount_off > r.price or amount_off <> round(amount_off,2) then
        raise exception 'Enter a positive discount in dollars and cents within the agreed price.';
      end if;
    else
      target := (p->>'original')::int;
      item := r.discounts->(target-1);
      if target is null or target<1 or item is null or (item->>'amount')::numeric <= 0
        or exists(select from jsonb_array_elements(r.discounts) x where (x->>'original')::int=target) then
        raise exception 'Choose an active discount.';
      end if;
      amount_off := -(item->>'amount')::numeric;
      period := (item->>'month')::int;
    end if;
    entry := jsonb_build_object('id',jsonb_array_length(r.discounts)+1,'month',period,
      'amount',amount_off,'original',target,'reason',memo,'actor',staff,'employee',actor,'created',now());
    update rentals set discounts=discounts||jsonb_build_array(entry) where id=rid;
    insert into events(employee,action,details) values(actor,op,
      jsonb_build_object('rental',rid,'actorName',staff,'discount',entry,'input',jsonb_build_object('reason',memo,'space',r.space)));
    response := jsonb_build_object('rental',rid,'discount',entry);
  else
    response := gt_internal.parking_before_discounts(op,p);
    if op='history' then
      select coalesce(jsonb_agg(x order by (x->>'id')::bigint desc),'[]') into response
      from (
        select value x from jsonb_array_elements(response)
        union all
        select jsonb_build_object('id',id,'action',action,'at',created,'actor',details->>'actorName',
          'discount',details->'discount','reason',details->'input'->>'reason')
        from events where action in ('discount','reverseDiscount') and details->>'rental'=rid::text
      ) entries;
    end if;
  end if;
  -- Existing writes and discounts share the lot lock. Reject the whole transaction
  -- if a payment, shortened stay or price edit would over-allocate an invoice.
  if rid is not null and op in ('discount','payment','details','reschedule','price','extend','renew') then
    select * into r from rentals where id=rid;
    if exists(
      select from (
        select (x->>'month')::int n,sum((x->>'amount')::numeric) deducted
        from jsonb_array_elements(r.discounts) x group by 1
      ) adjustments
      where deducted>0 and deducted + coalesce((select sum(amount) from payments
        where rental=rid and coalesce(billing_month,1)=n),0)
        > coalesce((r.months->(n-1)->>'amount')::numeric,r.price)
    ) then raise exception 'Amount exceeds the balance after discounts. Review this invoice.'; end if;
  end if;
  return response;
end $$;
revoke all on function gt_internal.parking(text,jsonb) from public, anon;
grant execute on function gt_internal.parking(text,jsonb) to authenticated;
create or replace function public.parking(op text, p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select gt_internal.parking($1,$2)
$$;
