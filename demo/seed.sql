insert into employees select id,case when id=auth.uid() then 'Alex Demo' else 'Sam Demo' end,case when id=auth.uid() then 'admin' else 'staff' end from auth.users;
do $$ declare n int; j jsonb; begin
foreach n in array array[1,3,4,6,7,9,11,14,15,18,19,20,23,25,28,30,33,34,37,39,40,42,43,46,47,48,51,55,56,58,59,61,63,66,68,70,71,74,76,79,80,81,84,86,87,89,91,92,93,96,97,99,101,102,105,108,110,114,117,119,120,122,125,127,128,130] loop
j:=parking(case when n%7=0 then 'reserve' else 'walk' end,jsonb_build_object('space',n,'arrival',now()+interval '1 hour','departure',now()+(2+n%48)*interval '1 hour','name',(array['Harbor','Sunbird','Dune','Blue Palm','Bay','Pelican'])[1+n%6]||' Freight '||n,'company','on','plate','TEST'||n,'phone','954-555-01'||lpad((n%100)::text,2,'0'),'price',120,'terms',case when n%5=0 then 'departure' else 'advance' end));
if n%5<>0 and n%11<>0 and n%7<>0 then perform parking('payment',j||jsonb_build_object('amount',120,'method',(array['Cash','Square','Zelle'])[1+n%3])); end if;
end loop;
perform parking('block','{"space":10,"reason":"Drain repair"}');
perform parking('block','{"space":75,"reason":"Resurfacing"}');
end $$;