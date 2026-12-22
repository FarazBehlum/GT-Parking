-- Accept wire transfers as a no-fee payment method with their own daily close
-- count. Existing receipts and saved closes are unchanged.
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('Cash','Zelle','Wire transfer','Square'));

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  expected_anchor text := '''Zelle'',coalesce(sum(amount) filter(where method=''Zelle''),0),';
  tender_anchor text := 'foreach tender in array array[''Cash'',''Zelle'',''Square''] loop
    amt := (p->>tender)::numeric;';
  message_anchor text := 'Enter all three amounts to the cent.';
  prior_anchor text := 'not in (''Cash'',''Zelle'',''Square'')';
begin
  -- The local demo replays this migration when reopening an existing database.
  if strpos(body,'Wire transfer')>0 then return; end if;
  if array_length(string_to_array(body,expected_anchor),1) is distinct from 2
     or array_length(string_to_array(body,tender_anchor),1) is distinct from 2
     or array_length(string_to_array(body,message_anchor),1) is distinct from 2
     or array_length(string_to_array(body,prior_anchor),1) is distinct from 2 then
    raise exception 'Review the payment implementation before migrating';
  end if;
  body := replace(body,expected_anchor,expected_anchor||'
    ''Wire transfer'',coalesce(sum(amount) filter(where method=''Wire transfer''),0),');
  body := replace(body,tender_anchor,$new$foreach tender in array array['Cash','Zelle','Wire transfer','Square'] loop
    -- A page opened before this update does not ask for a wire count.
    if tender='Wire transfer' and not p ? tender then
      if (expected->>tender)::numeric<>0 then
        raise exception 'Refresh and enter the wire transfer count.';
      end if;
      counted := counted || jsonb_build_object(tender,0);
      continue;
    end if;
    amt := (p->>tender)::numeric;$new$);
  body := replace(body,message_anchor,'Enter every amount to the cent.');
  execute replace(body,prior_anchor,'not in (''Cash'',''Zelle'',''Wire transfer'',''Square'')');
end
$migration$;
