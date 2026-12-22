-- Review findings 1 and 2 on online checkout (D-083).
-- 1. Judge a late payment by Square's payment time, not by when the
--    notification is processed, and recheck the space after the hold expires.
-- 2. A second payment on an already-paid order is acknowledged and goes to
--    staff review once, instead of rolling back and being retried forever.
-- 3. A repeated checkout reports an expired or changed hold instead of an
--    error, and a customer can release their own unpaid hold (link, release).
create table gt_internal.online_extra_payments (
  payment_id text primary key,
  token uuid not null references gt_internal.online_bookings,
  created timestamptz not null default now()
);
alter table gt_internal.online_extra_payments enable row level security;
revoke all on gt_internal.online_extra_payments from public,anon,authenticated;
create index online_extra_payments_token on gt_internal.online_extra_payments(token);

create or replace function gt_internal.online_booking(op text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  h gt_internal.online_bookings;
  zone_name constant text:='America/New_York';
  today date:=(now() at time zone zone_name)::date;
  from_day date:=(p->>'arrival')::date;
  to_day date:=(p->>'departure')::date;
  chosen int;
  plan_name text:=p->>'plan';
  unit_price int:=(p->'rates'->>plan_name)::int;
  total int;
  day_count int:=greatest(1,to_day-from_day);
  key_id uuid:=(p->>'token')::uuid;
  staff uuid:=(p->>'actor')::uuid;
  who jsonb:=p->'guest';
  start_at timestamptz;
  finish timestamptz;
  driver int;
  truck int;
  receipt int;
  stay public.rentals;
  pid text:=nullif(p->>'payment','');
  -- When the customer paid, from Square's payment record. Never later than now.
  paid_at timestamptz:=least(now(),coalesce(nullif(p->>'paid_at','')::timestamptz,now()));
  actor_name text;
begin
  if op='status' then
    select * into h from gt_internal.online_bookings where token=key_id;
    if not found then return jsonb_build_object('state','unknown'); end if;
    return jsonb_build_object('state',case when h.state='pending' and h.expires<=now() then 'expired' else h.state end,
      'arrival',h.first_day,'departure',h.last_day,'plan',h.plan,'cents',h.cents,'rental',h.rental,'expires',h.expires);
  end if;
  if op<>'availability' then perform id from public.spaces where id=1 for update; end if;
  if op in ('availability','hold') then
    if from_day is null or to_day is null or from_day<today or to_day<from_day
       or unit_price is null or unit_price<=0 then raise exception 'Check dates and rates'; end if;
    if plan_name='monthly' and to_day=(from_day+interval '1 month')::date-1 then
      total:=unit_price;
    elsif plan_name='weekly' and day_count between 7 and 28 and day_count%7=0 then
      total:=unit_price*(day_count/7);
    elsif plan_name='daily' and day_count<=31 then
      total:=unit_price*day_count;
    else raise exception 'Check parking period'; end if;
    start_at:=greatest(now(),from_day::timestamp at time zone zone_name);
    finish:=(to_day+1)::timestamp at time zone zone_name;
    if op='hold' then
      if (p->>'cents')::int is distinct from total then return '{"state":"price_changed"}'::jsonb; end if;
      if key_id is null or not exists(select from public.employees where id=staff and role='disabled' and name='Online reservations') then
        raise exception 'Online ledger identity unavailable';
      end if;
      if nullif(trim(who->>'name'),'') is null or nullif(trim(who->>'phone'),'') is null or
        nullif(trim(who->>'plate'),'') is null or nullif(trim(who->>'vehicle'),'') is null then
        raise exception 'Check guest details';
      end if;
      select * into h from gt_internal.online_bookings where token=key_id;
      if found then
        if h.state<>'pending' or h.expires<=now() then return '{"state":"expired"}'::jsonb; end if;
        if h.first_day<>from_day or h.last_day<>to_day or h.plan<>plan_name or h.cents<>total or h.guest<>who then
          return '{"state":"changed"}'::jsonb;
        end if;
        return jsonb_build_object('cents',h.cents,'expires',h.expires);
      end if;
      if exists(select from gt_internal.online_bookings b where b.state='pending' and b.expires>now()
        and (b.guest->>'phone'=who->>'phone' or b.guest->>'plate'=who->>'plate')) then
        return jsonb_build_object('state','duplicate');
      end if;
      if exists(select from public.rentals r join public.vehicles v on v.id=r.vehicle
        where upper(trim(v.plate))=who->>'plate' and r.state in ('reserved','active')
          and r.arrival<finish and (r.departure is null or r.departure>start_at or (r.state='active' and r.departure<=now()))) then
        return jsonb_build_object('state','duplicate');
      end if;
    end if;
    select s.id into chosen from public.spaces s
      where s.blocked is null and s.repair is null
        and not exists(select from public.rentals r where r.space=s.id and r.state in ('active','reserved')
          and r.arrival<finish and (r.departure is null or r.departure>start_at or (r.state='active' and r.departure<=now())))
        and not exists(select from gt_internal.online_bookings b where b.state='pending' and b.space=s.id
          and b.expires>now() and b.first_day<=to_day and b.last_day>=from_day)
      order by s.id limit 1;
    if chosen is null then return jsonb_build_object('state','full'); end if;
    if op='availability' then return jsonb_build_object('state','available','cents',total); end if;
    insert into gt_internal.online_bookings(token,space,first_day,last_day,plan,cents,guest,actor)
      values(key_id,chosen,from_day,to_day,plan_name,total,who,staff) returning * into h;
    return jsonb_build_object('cents',h.cents,'expires',h.expires);
  elsif op='attach' then
    update gt_internal.online_bookings set order_id=p->>'order',link_id=p->>'link'
      where token=key_id and state='pending' and expires>now() and (order_id is null or order_id=p->>'order');
    if not found then raise exception 'Hold expired'; end if;
    return '{"ok":true}'::jsonb;
  elsif op='link' then
    select * into h from gt_internal.online_bookings where token=key_id;
    if not found then return '{"state":"unknown"}'::jsonb; end if;
    return jsonb_build_object('state',case when h.state='pending' and h.expires<=now() then 'expired' else h.state end,
      'link',h.link_id,'order',h.order_id);
  elsif op='release' then
    -- Only after Square cancelled the link's order, or when no link exists.
    update gt_internal.online_bookings set state='expired'
      where token=key_id and state='pending' and order_id is not distinct from nullif(p->>'order','');
    return jsonb_build_object('released',found);
  elsif op='expired' then
    return coalesce((select jsonb_agg(jsonb_build_object('link',q.link_id,'order',q.order_id)) from
      (select link_id,order_id from gt_internal.online_bookings
       where state='pending' and expires<=now() and link_id is not null order by expires limit 25) q),'[]'::jsonb);
  elsif op='expire' then
    update gt_internal.online_bookings set state='expired' where order_id=p->>'order' and state='pending' and expires<=now();
    update gt_internal.online_bookings set guest='{}' where state in ('pending','expired') and expires<now()-interval '1 day' and guest<>'{}';
    return '{"ok":true}'::jsonb;
  elsif op='paid' and pid is not null then
    select * into h from gt_internal.online_bookings where order_id=p->>'order' for update;
    if not found then return '{"state":"unrelated"}'::jsonb; end if;
    if h.payment_id=pid then return jsonb_build_object('state',h.state); end if;
    if h.payment_id is not null then
      -- Keep the confirmed stay, acknowledge the notification and tell staff once.
      insert into gt_internal.online_extra_payments(payment_id,token) values(pid,h.token) on conflict do nothing;
      if found then
        insert into public.desk_items(kind,employee,note) values('handover',h.actor,
          'Review extra online payment '||pid||' for '||h.first_day||'. This order was already paid with '||h.payment_id||
          '. Check Square and refund the duplicate if the driver did not mean to pay twice.');
      end if;
      return '{"state":"review"}'::jsonb;
    end if;
    select name into actor_name from public.employees where id=h.actor;
    start_at:=greatest(now(),h.first_day::timestamp at time zone zone_name);
    finish:=(h.last_day+1)::timestamp at time zone zone_name;
    -- Judge lateness by the payment time, so a resent notification cannot cost
    -- an on-time payment its stay. An expired hold no longer blocks other
    -- bookings, so also check that the space is still free.
    if h.state<>'pending' or h.expires<=paid_at or start_at>=finish or (p->>'cents')::int is distinct from h.cents
       or p->>'currency' is distinct from 'USD' or not exists(select from public.spaces where id=h.space and blocked is null and repair is null)
       or exists(select from public.rentals where space=h.space and state='active' and departure<=now())
       or exists(select from public.rentals r where r.space=h.space and r.state in ('active','reserved')
         and r.arrival<finish and (r.departure is null or r.departure>start_at))
       or exists(select from gt_internal.online_bookings b where b.token<>h.token and b.state='pending' and b.space=h.space
         and b.expires>now() and b.first_day<=h.last_day and b.last_day>=h.first_day) then
      update gt_internal.online_bookings set state='review',payment_id=pid where token=h.token;
      insert into public.desk_items(kind,employee,note) values('handover',h.actor,
        'Review online payment '||pid||' for '||h.first_day||'. No space was confirmed. Check Square before rebooking or refunding.');
      return '{"state":"review"}'::jsonb;
    end if;
    update gt_internal.online_bookings set state='confirmed',payment_id=pid where token=h.token;
    -- Never give a public visitor access to any existing customer profile.
    who:=h.guest;
    insert into public.customers(name,phone,email) values(who->>'name',who->>'phone',nullif(who->>'email','')) returning id into driver;
    insert into public.vehicles(customer,plate,notes) values(driver,who->>'plate',who->>'vehicle') returning id into truck;
    insert into public.rentals(customer,vehicle,space,arrival,departure,departure_date,state,terms,notes,
      rate_plan,daily_rate,rate_start,billed_days,monthly_start,price) values(
      driver,truck,h.space,start_at,finish,h.last_day,'reserved','advance','Online reservation · '||h.plan,
      case h.plan when 'monthly' then 'monthly' when 'daily' then 'standard' end,
      case when h.plan='daily' then h.cents/100.0/greatest(1,h.last_day-h.first_day) end,
      case when h.plan='daily' then start_at end,
      case when h.plan='daily' then greatest(1,h.last_day-h.first_day) end,
      case when h.plan='monthly' then h.first_day end,h.cents/100.0) returning * into stay;
    insert into public.payments(rental,amount,method,employee,note,kind,billing_month,is_advance)
      values(stay.id,stay.price,'Square',h.actor,'Online · '||pid,'payment',1,true) returning id into receipt;
    insert into public.events(employee,action,details) values
      (h.actor,'reserve',jsonb_build_object('rental',stay.id,'actorName',actor_name,'after',to_jsonb(stay),'input',jsonb_build_object('space',h.space))),
      (h.actor,'payment',jsonb_build_object('rental',stay.id,'actorName',actor_name,'record',receipt,'input',jsonb_build_object('space',h.space)));
    update gt_internal.online_bookings set rental=stay.id,guest='{}' where token=h.token;
    return '{"state":"confirmed"}'::jsonb;
  end if;
  raise exception 'Invalid online operation';
end $$;
