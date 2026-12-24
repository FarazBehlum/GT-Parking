-- Booking page access for the staff database. Not an automatic migration: it creates
-- logins, so it stays out of supabase/migrations. Apply only with the owner's
-- approval, in one transaction, after a rehearsal on a fresh backup.
-- See docs/online-launch.md.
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
  if exists(select 1 from pg_namespace where nspname='gt_booking')
     or exists(select 1 from pg_roles where rolname in ('gt_booking_owner','gt_booking_web')) then
    raise exception 'Booking access already exists';
  end if;
end
$guard$;

-- The owner role holds the access and cannot sign in. The web role can sign in
-- only after a password is set in a later step, and can run one function.
create role gt_booking_owner nologin noinherit;
create role gt_booking_web login noinherit connection limit 6;
alter role gt_booking_web set search_path = '';
alter role gt_booking_web set statement_timeout = '7s';
alter role gt_booking_web set lock_timeout = '5s';
alter role gt_booking_web set idle_in_transaction_session_timeout = '15s';
-- The hosted administrator is not a superuser and needs this to act as the owner.
grant gt_booking_owner to current_user with inherit false, set true;

create schema gt_booking authorization gt_booking_owner;
grant usage on schema gt_internal to gt_booking_owner;
grant execute on function gt_internal.online_booking(text,jsonb) to gt_booking_owner;

set local role gt_booking_owner;
-- Everything the public page and its cleanup need. Recording a payment or refund
-- is left out on purpose: only the payment receiver may do that.
create function gt_booking.request(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if op is null or op not in ('availability','limited_hold','attach','status',
      'link','release','expired','expire','unreported')
    or p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Unsupported booking request' using errcode='22023';
  end if;
  return gt_internal.online_booking(op,p);
end $$;
revoke all on function gt_booking.request(text,jsonb) from public;
grant usage on schema gt_booking to gt_booking_web;
grant execute on function gt_booking.request(text,jsonb) to gt_booking_web;
reset role;

-- Check the result against this database's own grants. Any surprise cancels it all.
do $result$
declare
  web constant name := 'gt_booking_web';
  reached text;
begin
  select string_agg(n.nspname||'.'||c.relname, ',') into reached
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_(toast|temp)'
    and c.relkind in ('r','p','v','m','f') and has_schema_privilege(web,n.oid,'USAGE')
    and (has_any_column_privilege(web,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
      or has_table_privilege(web,c.oid,'DELETE,TRUNCATE,TRIGGER'));
  if reached is not null then raise exception 'The booking login can reach tables'; end if;
  select string_agg(n.nspname||'.'||p.proname, ',') into reached
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname not in ('pg_catalog','information_schema') and p.prosecdef
    and has_schema_privilege(web,n.oid,'USAGE') and has_function_privilege(web,p.oid,'EXECUTE');
  if reached is distinct from 'gt_booking.request' then
    raise exception 'The booking login can reach another privileged function';
  end if;
  if exists(select 1 from pg_auth_members where member=web::text::regrole)
     or exists(select 1 from pg_roles where rolname in (web,'gt_booking_owner')
       and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication))
     or has_schema_privilege('anon','gt_booking','USAGE')
     or has_schema_privilege('authenticated','gt_booking','USAGE')
     or has_schema_privilege('service_role','gt_booking','USAGE') then
    raise exception 'Booking roles have unexpected rights';
  end if;
  if md5(pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure))
     is distinct from current_setting('gt.expected_booking') then
    raise exception 'The booking function changed';
  end if;
end
$result$;
