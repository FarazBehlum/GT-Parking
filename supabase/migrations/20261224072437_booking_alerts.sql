-- Email alert to the owner for each new paid online booking (D-110). Separate
-- from the customer confirmation emails, which stay on hold (D-082). The alert is
-- queued in the same transaction that posts the stay. The cleanup run sends it
-- later, so the email service never delays or fails a payment notification.
create table gt_internal.booking_alerts (
  rental int primary key references public.rentals,
  state text not null default 'queued' check (state in ('queued','sent','failed')),
  attempts int not null default 0,
  next_try timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created timestamptz not null default now()
);
alter table gt_internal.booking_alerts enable row level security;
revoke all on gt_internal.booking_alerts from public,anon,authenticated;
create index booking_alerts_due on gt_internal.booking_alerts(next_try) where state='queued';

create function gt_internal.queue_booking_alert() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into gt_internal.booking_alerts(rental) values(new.rental) on conflict do nothing;
  return new;
end $$;
revoke all on function gt_internal.queue_booking_alert() from public,anon,authenticated;
create trigger queue_booking_alert after update of rental on gt_internal.online_bookings
  for each row when (old.rental is null and new.rental is not null and new.state='confirmed')
  execute function gt_internal.queue_booking_alert();

-- alert_due: give up after six tries, then claim up to 5 with a lease that doubles
-- as the retry delay. alert_sent / alert_failed: record the result.
-- Returns no customer details, because the public booking page's login calls this.
create function gt_internal.booking_alert(op text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  stay int:=(p->>'rental')::int;
  note text:=' was not delivered. The booking is confirmed. Tell the owner.';
  result jsonb;
begin
  if op='alert_due' then
    with dead as (
      update gt_internal.booking_alerts set state='failed'
      where state='queued' and next_try<=now() and attempts>=6 returning rental)
    insert into public.desk_items(kind,employee,note)
      select 'handover',h.actor,'The email alert for online booking CNF-'||lpad(d.rental::text,6,'0')||note
      from dead d join gt_internal.online_bookings h on h.rental=d.rental;
    with claimed as (
      update gt_internal.booking_alerts a set attempts=a.attempts+1,next_try=now()+interval '5 minutes'*(a.attempts+1)
      where a.rental in (select rental from gt_internal.booking_alerts where state='queued' and next_try<=now()
        order by next_try limit 5 for update skip locked)
      returning a.rental)
    select coalesce(jsonb_agg(jsonb_build_object('rental',c.rental,'space',r.space,'plan',h.plan,
      'arrival',h.first_day,'departure',h.last_day,'cents',h.cents) order by c.rental),'[]'::jsonb) into result
    from claimed c join gt_internal.online_bookings h on h.rental=c.rental
      join public.rentals r on r.id=c.rental;
    return result;
  elsif op='alert_sent' then
    update gt_internal.booking_alerts set state='sent',sent_at=now(),last_error=null
      where rental=stay and state='queued';
    return jsonb_build_object('ok',found);
  elsif op='alert_failed' then
    update gt_internal.booking_alerts set last_error=left(p->>'error',200),
      state=case when (p->>'final')::boolean then 'failed' else state end
      where rental=stay and state='queued';
    if not found then return '{"ok":false}'::jsonb; end if;
    -- A refused address will not improve, so tell staff now.
    if (p->>'final')::boolean then
      insert into public.desk_items(kind,employee,note)
        select 'handover',h.actor,'The email alert for online booking CNF-'||lpad(stay::text,6,'0')||note
        from gt_internal.online_bookings h where h.rental=stay;
    end if;
    return '{"ok":true}'::jsonb;
  end if;
  raise exception 'Invalid alert operation';
end $$;
revoke all on function gt_internal.booking_alert(text,jsonb) from public,anon,authenticated;
