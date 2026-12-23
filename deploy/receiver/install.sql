-- Payment receiver access for the staff database. Not an automatic migration:
-- it creates logins, so it stays out of supabase/migrations. Apply only with the
-- owner's approval, in one transaction, after a rehearsal on a fresh backup.
-- See docs/receiver-installation.md.
--
-- Run "begin", then set gt.expected_booking to the md5 of the rehearsed
-- gt_internal.online_booking definition, then this file, then "commit".
set local lock_timeout = '3s';
set local statement_timeout = '30s';
do $guard$
begin
  if current_setting('lock_timeout') <> '3s' then
    raise exception 'Run inside a transaction';
  end if;
  if md5(pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure))
     is distinct from nullif(current_setting('gt.expected_booking', true), '') then
    raise exception 'The booking function differs from the rehearsed version';
  end if;
  if exists(select 1 from pg_namespace where nspname='gt_receiver')
     or exists(select 1 from pg_roles where rolname in ('gt_receiver_owner','gt_payment_receiver')) then
    raise exception 'Receiver access already exists';
  end if;
end
$guard$;

-- The owner role holds the access and cannot sign in. The receiver role can sign
-- in only after a password is set in a later step, and can run one function.
create role gt_receiver_owner nologin noinherit;
create role gt_payment_receiver login noinherit connection limit 3;
alter role gt_payment_receiver set search_path = '';
alter role gt_payment_receiver set statement_timeout = '10s';
alter role gt_payment_receiver set lock_timeout = '5s';
alter role gt_payment_receiver set idle_in_transaction_session_timeout = '15s';
-- The hosted administrator is not a superuser and needs this to act as the owner.
grant gt_receiver_owner to current_user with inherit false, set true;

create schema gt_receiver authorization gt_receiver_owner;
grant usage on schema gt_internal to gt_receiver_owner;
grant execute on function gt_internal.online_booking(text,jsonb) to gt_receiver_owner;
grant select(token,order_id,payment_id) on gt_internal.online_bookings to gt_receiver_owner;
grant select(token,payment_id) on gt_internal.online_extra_payments to gt_receiver_owner;
create policy receiver_match on gt_internal.online_bookings
  for select to gt_receiver_owner using (true);
create policy receiver_extra on gt_internal.online_extra_payments
  for select to gt_receiver_owner using (true);

set local role gt_receiver_owner;
create table gt_receiver.square_events (
  event_id text primary key, payment_id text not null, event_type text not null,
  outcome text not null, received_at timestamptz not null default now()
);
create table gt_receiver.square_payment_orders (
  payment_id text primary key, order_id text not null
);
-- Row security stays on with no policy, so only the owner role can read them.
alter table gt_receiver.square_events enable row level security;
alter table gt_receiver.square_payment_orders enable row level security;

create function gt_receiver.record_payment(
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
  insert into gt_receiver.square_events(event_id,payment_id,event_type,outcome)
    values(eid,pid,kind,'processing') on conflict do nothing;
  if not found then
    if exists(select 1 from gt_receiver.square_events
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
      insert into gt_receiver.square_payment_orders as binding(payment_id,order_id)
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
  update gt_receiver.square_events set outcome=result where event_id=eid;
  return result;
end $$;
revoke all on function gt_receiver.record_payment from public;
grant usage on schema gt_receiver to gt_payment_receiver;
grant execute on function gt_receiver.record_payment to gt_payment_receiver;
reset role;

-- Check the result against this database's own grants. Any surprise cancels it all.
do $result$
declare
  login constant name := 'gt_payment_receiver';
  reached text;
begin
  select string_agg(n.nspname||'.'||c.relname, ',') into reached
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_(toast|temp)'
    and c.relkind in ('r','p','v','m','f') and has_schema_privilege(login,n.oid,'USAGE')
    and (has_any_column_privilege(login,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      or has_table_privilege(login,c.oid,'DELETE,TRUNCATE,TRIGGER'));
  if reached is not null then raise exception 'The receiver login can reach tables'; end if;
  select string_agg(n.nspname||'.'||p.proname, ',') into reached
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname not in ('pg_catalog','information_schema') and p.prosecdef
    and has_schema_privilege(login,n.oid,'USAGE') and has_function_privilege(login,p.oid,'EXECUTE');
  if reached is distinct from 'gt_receiver.record_payment' then
    raise exception 'The receiver login can reach another privileged function';
  end if;
  if exists(select 1 from pg_auth_members where member=login::text::regrole)
     or exists(select 1 from pg_roles where rolname in (login,'gt_receiver_owner')
       and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))
     or has_schema_privilege('anon','gt_receiver','USAGE')
     or has_schema_privilege('authenticated','gt_receiver','USAGE')
     or has_schema_privilege('service_role','gt_receiver','USAGE') then
    raise exception 'Receiver roles have unexpected rights';
  end if;
  if md5(pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure))
     is distinct from current_setting('gt.expected_booking') then
    raise exception 'The booking function changed';
  end if;
end
$result$;
