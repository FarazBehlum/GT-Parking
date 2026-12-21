-- Extend the existing locked collect transaction. Keep all prior quotes,
-- receipts and original daily rates. Only new pricing uses the single rate.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  wrapper text := pg_get_functiondef('gt_internal.parking(text,jsonb)'::regprocedure);
  collect_start text := 'if op=''collect'' then';
  collect_parts text := 'for unit_row in select value from jsonb_array_elements(units) loop';
  refund_end text := 'values(pay.rental,pay.billing_month,-amt,pay.method,actor,reason,pay.id,op) returning id into new_id;';
  remove_item text := 'item := r.charges->(target-1);';
  anchor text;
begin
  if strpos(body,'confirmCardFee')>0 then return; end if;
  foreach anchor in array array[collect_start,refund_end] loop
    if array_length(string_to_array(body,anchor),1) is distinct from 2 then
      raise exception 'Review payment handling before migrating';
    end if;
  end loop;
  if array_length(string_to_array(wrapper,remove_item),1) is distinct from 2
     or strpos(body,collect_parts)<=strpos(body,collect_start)
     or strpos(body,collect_parts)>=strpos(body,'if op=''groupReserve'' then') then
    raise exception 'Review receipt and charge handling before migrating';
  end if;
  body:=replace(body,collect_start,$new$
if plan='credit' and op in ('reserve','walk','price','priorWalk','groupReserve','details') then
  raise exception 'Refresh and choose the daily parking rate. Select the payment method when collecting.';
end if;
if op<>'collect' and p ?| array['cardFee','cardRate','confirmCardFee'] then
  raise exception 'Use Record payment for a card processing fee.';
end if;
$new$ || collect_start);

  -- The first loop handles split receipts. Its stale check has already run.
  body:=overlay(body placing $new$
  if p ?| array['cardFee','cardRate','confirmCardFee'] then
    declare
      base numeric:=(units->0->>'amount')::numeric;
      rate constant numeric:=5;
      fee numeric;
      line jsonb;
      result jsonb;
    begin
      if jsonb_array_length(units)<>1 or units->0->>'method' is distinct from 'Square'
         or r.price is null or r.rate_plan='credit' or p->>'confirmCardFee' is distinct from 'yes' then
        raise exception 'Confirm one eligible credit payment at the base parking rate.';
      end if;
      if (p->>'cardRate')::numeric is distinct from rate or base is null
         or base<=0 or base='NaN'::numeric or base<>round(base,2) then
        raise exception 'Review the base payment and fixed 5 percent fee.';
      end if;
      fee:=round(base*rate/100,2);
      if fee<=0 or fee is distinct from (p->>'cardFee')::numeric then
        raise exception 'Review the card processing fee and total.';
      end if;
      -- The charge and payment are written on the same invoice. Standard
      -- payment checks still enforce discounts, balance and billing period.
      line:=public.parking('charge',jsonb_build_object(
        'rental',rid,'revision',p->>'revision','month',coalesce((p->>'billingMonth')::int,1),
        'description','Card processing fee (5%)','amount',fee))->'charge';
      result:=public.parking('payment',jsonb_build_object(
        'rental',rid,'billingMonth',p->>'billingMonth','advance',p->>'advance',
        'method','Square','amount',base+fee,'note',units->0->>'note'));
      update rentals set charges=jsonb_set(charges,array[((line->>'id')::int-1)::text],
        line||jsonb_build_object('cardReceipt',(result->>'record')::int,'cardOriginal',fee))
        where id=rid;
      return result||jsonb_build_object('cardFee',fee,'total',base+fee);
    end;
  end if;
  $new$ from strpos(body,collect_parts) for 0);

  -- Refunds and corrections are gross amounts. Reverse the proportional
  -- fee with each adjustment, using the original amount to avoid penny drift.
  body:=replace(body,refund_end,refund_end || $new$
if pay.method='Square' then
  declare
    entries jsonb;
    fee_line jsonb;
    remaining_fee numeric;
    employee_name text;
    item jsonb;
    undo boolean;
  begin
    select charges into entries from rentals where id=pay.rental for update;
    select x into fee_line from jsonb_array_elements(entries) x
      where (x->>'cardReceipt')::int=pay.id and x->>'original' is null
        and not exists(select from jsonb_array_elements(entries) y where y->>'original'=x->>'id');
    if found then
      select round((fee_line->>'cardOriginal')::numeric*(pay.amount+sum(amount))/pay.amount,2)
        into remaining_fee from payments where original=pay.id;
      if remaining_fee<(fee_line->>'amount')::numeric then
        select name into employee_name from employees where id=actor;
        -- Preserve immutable charge history and the existing active-line
        -- convention. A partial refund leaves a smaller replacement line.
        foreach undo in array array[true,false] loop
          exit when not undo and remaining_fee=0;
          item:=fee_line||jsonb_build_object(
            'id',jsonb_array_length(entries)+1,'employee',actor,'actor',employee_name,'created',now(),
            'amount',case when undo then -(fee_line->>'amount')::numeric else remaining_fee end,
            'original',case when undo then fee_line->'id' end,'reason',reason);
          entries:=entries||jsonb_build_array(item);
          insert into events(employee,action,details) values(actor,case when undo then 'removeCharge' else 'charge' end,
            jsonb_build_object('rental',pay.rental,'actorName',employee_name,'charge',item,
              'input',jsonb_build_object('reason',reason,'original',pay.id)));
        end loop;
        update rentals set charges=entries where id=pay.rental;
      end if;
    end if;
  end;
end if;
$new$);
  execute body;
  execute replace(wrapper,remove_item,remove_item || $new$
      if item ? 'cardReceipt' then
        raise exception 'Adjust the original card payment to reverse its fee.';
      end if;
$new$);
end
$migration$;
