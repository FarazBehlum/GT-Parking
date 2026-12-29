-- The existing parking dispatcher authenticates the employee and holds the
-- lot write lock. Keep invoice membership immutable in the activity log.
create or replace function gt_internal.combined_payment(op text,p jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 actor uuid:=auth.uid();
 staff text;
 payer int:=(p->>'payer')::int;
 ref text:=p->>'number';
 request_id uuid:=(p->>'requestId')::uuid;
 invoice jsonb;
 items jsonb;
 entry jsonb;
 current_lines jsonb:='[]';
 result jsonb;
 receipts jsonb:='[]';
 b public.rentals;
 period int;
 base numeric;
 gross numeric;
 paid numeric;
 due numeric;
 outstanding numeric:=0;
 positive numeric:=0;
 amount_cents numeric;
 split jsonb;
 version text;
begin
 select name into staff from public.employees where id=actor and role in ('manager','admin');
 if not found then raise exception 'Only admins and managers can manage combined invoices.'; end if;
 if op='combinedList' then
  return (select coalesce(jsonb_agg(jsonb_build_object('number',details->>'number','created',created,
    'amount',details->'amount','count',jsonb_array_length(details->'lines')) order by id desc),'[]')
    from public.events where action='combinedInvoice' and details->>'payer'=payer::text);
 end if;
 if ref is null or ref !~ '^INV-C[A-F0-9]{12}$' or not exists(select from public.customers where id=payer) then
   raise exception 'Choose a valid customer and invoice.';
 end if;
 select details into invoice from public.events where action='combinedInvoice' and details->>'number'=ref;
 if op='combinedInvoice' then
   if invoice is not null then raise exception 'Invoice already saved. Reopen it from the list.'; end if;
   items:=(p->>'lines')::jsonb;
   if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)=0 then raise exception 'Select invoice lines.'; end if;
 else
   if invoice is null or invoice->>'payer' is distinct from payer::text then raise exception 'Invoice not found.'; end if;
   items:=invoice->'lines';
 end if;
 if op='combinedPayment' then
   if request_id is null then raise exception 'Missing payment reference.'; end if;
   select details into result from public.events where action='combinedPayment' and details->>'requestId'=request_id::text;
   if found then
     if result->>'number' is distinct from ref or result->>'version' is distinct from p->>'version' then raise exception 'Payment reference already used.'; end if;
     return result;
   end if;
 end if;
 for entry in select value from jsonb_array_elements(items) loop
   select * into b from public.rentals where id=(entry->>'rental')::int;
   period:=(entry->>'month')::int;
   if not found or b.state='cancelled' or b.price is null or b.customer is distinct from (entry->>'customer')::int
     or period is null or period<1 or period>greatest(1,jsonb_array_length(b.months)) then
      raise exception 'A stay changed or was cancelled. Prepare a new invoice.';
   end if;
   if current_lines @> jsonb_build_array(jsonb_build_object('rental',b.id,'month',period)) then raise exception 'Duplicate invoice line.'; end if;
   base:=coalesce((b.months->(period-1)->>'amount')::numeric,b.price);
   gross:=round(100*(base+gt_internal.charge_total(b.charges,period)-
      (select coalesce(sum((x->>'amount')::numeric),0) from jsonb_array_elements(b.discounts) x where (x->>'month')::int=period)));
   select round(100*coalesce(sum(amount),0)) into paid from public.payments where rental=b.id and coalesce(billing_month,1)=period;
   due:=gross-paid;
   if gross is distinct from (entry->>'gross')::numeric or (op='combinedInvoice' and due is distinct from (entry->>'due')::numeric) then
     raise exception 'Charges or payments changed. Refresh and prepare a new invoice.';
   end if;
   current_lines:=current_lines||jsonb_build_array(jsonb_build_object('rental',b.id,'customer',b.customer,
     'month',period,'space',b.space,'gross',gross,'due',due));
   outstanding:=outstanding+due;
   positive:=positive+greatest(0,due);
 end loop;
 if op='combinedInvoice' then
  result:=jsonb_build_object('actorName',staff,'payer',payer,'number',ref,'amount',outstanding,'lines',current_lines);
  insert into public.events(employee,action,details) values(actor,op,result);
  return result;
 end if;
 if op='combinedBalance' then
   return jsonb_build_object('due',outstanding,'lines',current_lines,'history',
    (select coalesce(jsonb_agg(jsonb_build_object('amount',details->'amount','method',details->>'method',
     'created',created,'receipts',details->'receipts') order by id desc),'[]')
     from public.events where action='combinedPayment' and details->>'number'=ref));
 end if;
 if op not in ('combinedQuote','combinedPayment') or coalesce(p->>'method','') not in ('Cash','Square','Zelle','Wire transfer','Third-party site')
   or coalesce(p->>'amount','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' then raise exception 'Choose a method and enter dollars and cents.'; end if;
 amount_cents:=(p->>'amount')::numeric*100;
 if amount_cents<=0 or amount_cents>outstanding then raise exception 'Enter a positive amount within the remaining invoice balance.'; end if;
 -- Largest remainder in whole cents, with stable ties by stay and period.
 with shares as (
  select x,div(amount_cents*(x->>'due')::numeric,positive) as whole,
    mod(amount_cents*(x->>'due')::numeric,positive) as fraction
  from jsonb_array_elements(current_lines) x where (x->>'due')::numeric>0
 ), ranked as (
  select x,whole+case when row_number() over(order by fraction desc,(x->>'rental')::int,(x->>'month')::int)
    <=amount_cents-sum(whole) over() then 1 else 0 end as allocated from shares
 )
 select jsonb_agg(x||jsonb_build_object('allocated',allocated) order by (x->>'rental')::int,(x->>'month')::int)
 into split from ranked;
 version:=md5(jsonb_build_array(ref,current_lines,split,p->>'method',p->>'note')::text);
 result:=jsonb_build_object('number',ref,'method',p->>'method','amount',amount_cents,
   'remaining',outstanding-amount_cents,'lines',split,'version',version);
 if op='combinedQuote' then return result; end if;
 if version is distinct from p->>'version' then raise exception 'Balances changed. Review the allocation again.'; end if;
 for entry in select value from jsonb_array_elements(split) loop
   if (entry->>'allocated')::numeric>0 then
     receipts:=receipts||jsonb_build_array(gt_internal.parking('payment',jsonb_build_object(
       'rental',entry->'rental','billingMonth',entry->'month','method',p->>'method',
       'amount',(entry->>'allocated')::numeric/100,'note',concat_ws(' ',ref,nullif(btrim(p->>'note'),''))))->'record');
   end if;
 end loop;
 result:=result||jsonb_build_object('payer',payer,'actorName',staff,'requestId',request_id,'receipts',receipts);
 insert into public.events(employee,action,details) values(actor,op,result);
 return result;
end $$;
revoke all on function gt_internal.combined_payment(text,jsonb) from public,anon,authenticated;

do $patch$
declare
 body text:=pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
 marker text:=$m$if op='history' then$m$;
 hook text:=$h$if op in ('combinedList','combinedInvoice','combinedBalance','combinedQuote','combinedPayment') then
    return gt_internal.combined_payment(op,p);
  end if;
  $h$;
begin
 if strpos(body,hook)=0 then
   if strpos(body,marker)=0 then raise exception 'Missing billing operation anchor'; end if;
   execute replace(body,marker,hook||marker);
 end if;
end $patch$;
