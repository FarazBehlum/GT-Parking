-- Disposable rehearsal only. No credentials or production migration.
begin;
create role rehearsal_writer nologin noinherit;
create role rehearsal_receiver login noinherit;
create schema rehearsal_api authorization rehearsal_writer;
revoke all on schema rehearsal_api from public;
grant usage on schema rehearsal_api to rehearsal_receiver;
grant usage on schema gt_internal to rehearsal_writer;
grant execute on function gt_internal.online_booking(text,jsonb) to rehearsal_writer;
grant select(token,order_id,payment_id) on gt_internal.online_bookings to rehearsal_writer;
grant select(token,payment_id) on gt_internal.online_extra_payments to rehearsal_writer;
create policy rehearsal_match on gt_internal.online_bookings for select to rehearsal_writer using (true);
create policy rehearsal_extra on gt_internal.online_extra_payments for select to rehearsal_writer using (true);

create table gt_internal.square_events (
  event_id text primary key, payment_id text not null, event_type text not null,
  outcome text not null, received_at timestamptz not null default now()
);
create table gt_internal.square_payment_orders (
  payment_id text primary key, order_id text not null
);
alter table gt_internal.square_events enable row level security;
alter table gt_internal.square_payment_orders enable row level security;
revoke all on gt_internal.square_events, gt_internal.square_payment_orders
  from public, anon, authenticated, rehearsal_receiver;
grant select, insert, update(outcome) on gt_internal.square_events to rehearsal_writer;
grant select, insert, update(order_id) on gt_internal.square_payment_orders to rehearsal_writer;
create policy rehearsal_events on gt_internal.square_events to rehearsal_writer using (true) with check (true);
create policy rehearsal_orders on gt_internal.square_payment_orders to rehearsal_writer using (true) with check (true);

set local role rehearsal_writer;
create function rehearsal_api.record_payment(
  eid text, pid text, kind text, status text, ord text, tagged boolean,
  cents integer, currency text, paid_at timestamptz, refund integer
) returns text language plpgsql security definer set search_path = '' as $$
declare
  booking uuid;
  result text;
begin
  if eid is null or eid !~ '^[a-zA-Z0-9_-]{1,128}$'
    or pid is null or pid !~ '^[a-zA-Z0-9_-]{1,128}$'
    or kind is null or kind not in ('payment.created','payment.updated')
    or status is null or status not in ('PENDING','APPROVED','FAILED','CANCELED','COMPLETED')
    or tagged is null then
    raise exception 'Invalid payment event' using errcode='22023';
  end if;
  insert into gt_internal.square_events(event_id,payment_id,event_type,outcome)
    values(eid,pid,kind,'processing') on conflict do nothing;
  if not found then
    if exists(select 1 from gt_internal.square_events
      where event_id=eid and payment_id=pid and event_type=kind and outcome<>'processing')
      then return 'duplicate'; end if;
    raise exception 'Payment reconciliation incomplete';
  end if;

  if status <> 'COMPLETED' then
    result := 'not_completed';
  else
    select token into booking from gt_internal.online_bookings where order_id=ord;
    if not found then
      if tagged then raise exception 'Payment reconciliation incomplete'; end if;
      result := 'unrelated';
    else
      if cents is null or cents<=0 or currency is null or currency !~ '^[A-Z]{3}$'
        or paid_at is null or not isfinite(paid_at) or paid_at>clock_timestamp() or refund<0
        then raise exception 'Invalid payment details' using errcode='22023'; end if;
      insert into gt_internal.square_payment_orders as binding(payment_id,order_id)
        values(pid,ord) on conflict(payment_id) do update set order_id=excluded.order_id
        where binding.order_id=excluded.order_id;
      if not found or exists(select 1 from gt_internal.online_bookings where payment_id=pid and token<>booking)
        or exists(select 1 from gt_internal.online_extra_payments where payment_id=pid and token<>booking)
        then raise exception 'Payment reconciliation incomplete'; end if;
      -- No caller-selected operation, booking token, employee or guest fields.
      result := gt_internal.online_booking(case when refund is null then 'paid' else 'refunded' end,
        jsonb_build_object('payment',pid,'order',ord,'cents',cents,'currency',currency,
          'paid_at',paid_at,'refunded_cents',coalesce(refund,0)))->>'state';
      if result is null or result not in ('confirmed','review') then
        raise exception 'Payment reconciliation incomplete';
      end if;
      if refund is not null then result:='refund_review'; end if;
    end if;
  end if;
  update gt_internal.square_events set outcome=result where event_id=eid;
  return result;
end $$;
revoke all on function rehearsal_api.record_payment from public;
grant execute on function rehearsal_api.record_payment to rehearsal_receiver;
commit;
