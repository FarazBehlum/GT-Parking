-- Confirmation emails for verified online bookings (D-082). The message is
-- queued in the same transaction that posts the stay, before the guest's
-- details are cleared from the hold. The cleanup run sends it later, so the
-- email service never delays or fails a payment notification.
create table gt_internal.booking_emails (
  id bigint generated always as identity primary key,
  rental int not null unique references public.rentals,
  recipient text not null check (length(recipient) between 3 and 254),
  name text not null,
  plate text not null,
  state text not null default 'queued' check (state in ('queued','sent','failed')),
  attempts int not null default 0,
  next_try timestamptz not null default now(),
  message_id text,
  last_error text,
  sent_at timestamptz,
  created timestamptz not null default now()
);
alter table gt_internal.booking_emails enable row level security;
revoke all on gt_internal.booking_emails from public,anon,authenticated;
create index booking_emails_due on gt_internal.booking_emails(next_try) where state='queued';

-- Runs inside online_booking('paid'). It must never raise, or the payment
-- would roll back: skip unusable addresses and ignore replays.
create function gt_internal.queue_booking_email() returns trigger
language plpgsql set search_path='' as $$
declare
  address text:=trim(coalesce(old.guest->>'email',''));
begin
  if address ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(address)<=254 then
    insert into gt_internal.booking_emails(rental,recipient,name,plate)
      values(new.rental,address,coalesce(old.guest->>'name',''),coalesce(old.guest->>'plate',''))
      on conflict (rental) do nothing;
  end if;
  return new;
end $$;
revoke all on function gt_internal.queue_booking_email() from public,anon,authenticated;
create trigger queue_confirmation_email after update of rental on gt_internal.online_bookings
  for each row when (old.rental is null and new.rental is not null and new.state='confirmed')
  execute function gt_internal.queue_booking_email();

-- due: give up on stale messages, then claim up to 10 with a lease that
-- doubles as the retry delay. sent / failed: record the Postmark result.
create function gt_internal.booking_email(op text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  e gt_internal.booking_emails;
  b gt_internal.online_bookings;
  result jsonb;
begin
  if op='due' then
    with dead as (
      update gt_internal.booking_emails set state='failed',last_error=coalesce(last_error,'Not sent')
      where state='queued' and next_try<=now() and (attempts>=6 or created<now()-interval '1 day')
      returning rental)
    insert into public.desk_items(kind,employee,note)
      select 'handover',h.actor,'Confirmation email for CNF-'||lpad(d.rental::text,6,'0')||
        ' was not delivered. Call the driver with their confirmation number.'
      from dead d join gt_internal.online_bookings h on h.rental=d.rental;
    with claimed as (
      update gt_internal.booking_emails m set attempts=m.attempts+1,next_try=now()+interval '5 minutes'*(m.attempts+1)
      where m.id in (select id from gt_internal.booking_emails where state='queued' and next_try<=now()
        order by id limit 10 for update skip locked)
      returning m.*)
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'rental',c.rental,'recipient',c.recipient,
      'name',c.name,'plate',c.plate,'plan',h.plan,'arrival',h.first_day,'departure',h.last_day,'cents',h.cents)
      order by c.id),'[]'::jsonb) into result
    from claimed c join gt_internal.online_bookings h on h.rental=c.rental;
    return result;
  end if;
  select * into e from gt_internal.booking_emails where id=(p->>'id')::bigint and state='queued' for update;
  if not found then return '{"ok":false}'::jsonb; end if;
  select * into b from gt_internal.online_bookings where rental=e.rental;
  if op='sent' then
    update gt_internal.booking_emails set state='sent',sent_at=now(),last_error=null,
      message_id=left(nullif(p->>'message',''),100) where id=e.id;
    insert into public.events(employee,action,details) values(b.actor,'emailDocument',jsonb_build_object(
      'rental',e.rental,'actorName',(select name from public.employees where id=b.actor),
      'document','Confirmation','number','CNF-'||lpad(e.rental::text,6,'0'),'recipient',e.recipient,'delivered',true));
    return '{"ok":true}'::jsonb;
  elsif op='failed' then
    update gt_internal.booking_emails set last_error=left(coalesce(p->>'error','Send failed'),200),
      state=case when (p->>'final')::boolean then 'failed' else state end where id=e.id;
    if (p->>'final')::boolean then
      insert into public.desk_items(kind,employee,note) values('handover',b.actor,'Confirmation email for CNF-'||
        lpad(e.rental::text,6,'0')||' was not delivered. Call the driver with their confirmation number.');
    end if;
    return '{"ok":true}'::jsonb;
  end if;
  raise exception 'Invalid email operation';
end $$;
revoke all on function gt_internal.booking_email(text,jsonb) from public,anon,authenticated;
create function public.booking_email(op text,p jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select gt_internal.booking_email(op,p) $$;
revoke all on function public.booking_email(text,jsonb) from public,anon,authenticated;
do $$ begin
  if exists(select from pg_roles where rolname='service_role') then
    grant execute on function gt_internal.booking_email(text,jsonb), public.booking_email(text,jsonb) to service_role;
  end if;
end $$;
