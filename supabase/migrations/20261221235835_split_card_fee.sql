-- A split can contain both no-fee Square receipts and credit receipts.
-- Keep the existing stay lock, revision check, invoice caps and refund links.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  first_mark text := 'if p ?| array[''cardFee'',''cardRate'',''confirmCardFee''] then';
  last_mark text := 'if op=''groupReserve'' then';
  pos int := strpos(body,first_mark);
  stop_at int := strpos(body,last_mark);
begin
  if strpos(body,'SquareFee')>0 then return; end if;
  if pos<=strpos(body,'if op=''collect'' then') or stop_at<=pos
     or array_length(string_to_array(body,first_mark),1) is distinct from 2
     or array_length(string_to_array(body,last_mark),1) is distinct from 2
     or strpos(substr(body,pos,stop_at-pos),'cardOriginal')=0 then
    raise exception 'Review collection and card fee handling before migrating';
  end if;
  execute overlay(body placing $new$
  declare
    rate constant numeric:=5;
    requested boolean:=p ?| array['cardFee','cardRate','confirmCardFee'];
    -- Earlier clients post a single Square receipt with a confirmed fee.
    legacy_card boolean:=requested and jsonb_array_length(units)=1 and units->0->>'method'='Square';
    base numeric;
    fee numeric;
    total_fees numeric:=0;
    gross numeric:=0;
    line jsonb;
    result jsonb;
    method_name text;
    stay_revision text:=p->>'revision';
  begin
    if requested or exists(select from jsonb_array_elements(units) x where x->>'method'='SquareFee') then
      if r.price is null or r.rate_plan='credit' or p->>'confirmCardFee' is distinct from 'yes'
         or not (coalesce(legacy_card,false) or exists(select from jsonb_array_elements(units) x where x->>'method'='SquareFee')) then
        raise exception 'Confirm eligible credit payments at the base parking rate.';
      end if;
      if (p->>'cardRate')::numeric is distinct from rate then
        raise exception 'Review the base payment and fixed 5 percent fee.';
      end if;
    end if;
    for unit_row in select value from jsonb_array_elements(units) loop
      base:=(unit_row->>'amount')::numeric;
      method_name:=unit_row->>'method';
      fee:=0;
      if method_name='SquareFee' or legacy_card then
        if base is null or base<=0 or base='NaN'::numeric or base<>round(base,2) then
          raise exception 'Review the base payment and fixed 5 percent fee.';
        end if;
        fee:=round(base*rate/100,2);
        if fee<=0 then raise exception 'Card processing fee rounds to zero. Choose the no-fee method.'; end if;
        method_name:='Square';
        line:=public.parking('charge',jsonb_build_object(
          'rental',rid,'revision',stay_revision,'month',coalesce((p->>'billingMonth')::int,1),
          'description','Card processing fee (5%)','amount',fee))->'charge';
      end if;
      result:=public.parking('payment',jsonb_build_object(
        'rental',rid,'billingMonth',p->>'billingMonth','advance',p->>'advance',
        'method',method_name,'amount',base+fee,'note',unit_row->>'note'));
      if fee>0 then
        -- Link each fee to its own card receipt. A second fee on this
        -- invoice must use the revision produced by the first.
        update rentals as b set charges=jsonb_set(charges,array[((line->>'id')::int-1)::text],
          line||jsonb_build_object('cardReceipt',(result->>'record')::int,'cardOriginal',fee))
          where id=rid returning md5(to_jsonb(b)::text) into stay_revision;
        total_fees:=total_fees+fee;
      end if;
      gross:=gross+base+fee;
    end loop;
    if requested then
      if total_fees is distinct from (p->>'cardFee')::numeric then
        raise exception 'Review the card processing fee and total.';
      end if;
      return (case when jsonb_array_length(units)=1 then result else jsonb_build_object('rental',rid) end)
        ||jsonb_build_object('cardFee',total_fees,'total',gross);
    end if;
    return jsonb_build_object('rental',rid);
  end;
end if;
$new$ from pos for stop_at-pos);
end
$migration$;
