-- Undo an accidental check-in without losing the reservation, its payments or
-- the audit trail. One function decides eligibility for both the button shown
-- to employees and the write itself.
create or replace function gt_internal.checkin_undo(stay public.rentals, viewer text)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  entry public.events;
  latest public.events;
  prior jsonb;
  blocker text;
begin
  if stay.state is distinct from 'active' or stay.checked_in is null or stay.lease_type is not null
     or viewer is null or viewer not in ('staff','manager','admin') then
    return null;
  end if;
  select * into entry from public.events e
    where e.details->>'rental'=stay.id::text and e.action in ('checkin','walk')
    order by e.id desc limit 1;
  if not found then return null; end if;
  -- Staff correct their own shift. Older check-ins need a supervisor.
  if viewer='staff' and (entry.created at time zone 'America/New_York')::date
       <> (now() at time zone 'America/New_York')::date then
    return null;
  end if;
  prior:=entry.details->'before';
  if entry.action='checkin' and prior->>'state' is distinct from 'reserved' then return null; end if;
  select * into latest from public.events e
    where e.details->>'rental'=stay.id::text
      and e.action in ('reserve','walk','checkin','checkout','noShow','cancel','reschedule','extend','move','price','details','renew','endLease')
    order by e.id desc limit 1;
  if latest.id<>entry.id then
    blocker:='This stay was changed after check-in, so the check-in can no longer be undone. Review the change log.';
  elsif entry.action='walk' and (select coalesce(sum(amount),0) from public.payments where rental=stay.id)<>0 then
    blocker:='A payment is recorded on this walk-in. Ask a manager to refund or correct it first.';
  end if;
  return jsonb_build_object('from',case entry.action when 'walk' then 'walk' else 'reservation' end,
    'entered',entry.created,'arrival',prior->'arrival','blocked',blocker);
end $$;
revoke all on function gt_internal.checkin_undo(public.rentals,text) from public,anon,authenticated;

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  read_anchor text := 'to_jsonb(b) || jsonb_build_object(''extra_days'',gt_internal.extra_days(b,now()))';
  write_anchor text := 'when op=''checkin'' and r.state=''reserved''';
  audit_anchor text := '''renew'',''endLease'')';
begin
  -- The local demo replays this migration when reopening an existing database.
  if strpos(body,'undoCheckin')>0 then return; end if;
  if array_length(string_to_array(body,read_anchor),1) is distinct from 2
     or array_length(string_to_array(body,write_anchor),1) is distinct from 2
     -- The history query and the saved after-image.
     or array_length(string_to_array(body,audit_anchor),1) is distinct from 3 then
    raise exception 'Review the check-in implementation before migrating';
  end if;
  body := replace(body,read_anchor,
    'to_jsonb(b) || jsonb_build_object(''extra_days'',gt_internal.extra_days(b,now()),''undo_checkin'',gt_internal.checkin_undo(b,access_role))');
  body := replace(body,audit_anchor,'''renew'',''endLease'',''undoCheckin'')');
  execute replace(body,write_anchor,$new$when op='undoCheckin' then
  declare
    undo jsonb := gt_internal.checkin_undo(r,access_role);
    prior jsonb;
  begin
    if undo is null then
      raise exception 'This check-in cannot be undone. Staff can undo only on the day it was entered. Ask a manager to review older check-ins.';
    end if;
    if undo->>'blocked' is not null then raise exception '%',undo->>'blocked'; end if;
    if reason is null or reason !~ '[^[:space:]]' or length(reason)>500 then
      raise exception 'Enter a reason of up to 500 characters.';
    end if;
    if p->>'revision' is distinct from md5(previous::text) or p->>'confirmUndo' is distinct from 'yes' then
      raise exception 'This stay changed. Reopen it and confirm the undo.';
    end if;
    if undo->>'from'='walk' then
      update rentals set state='cancelled',checked_in=null where id=rid;
    else
      select e.details->'before' into strict prior from events e
        where e.details->>'rental'=rid::text and e.action='checkin' order by e.id desc limit 1;
      update rentals set state='reserved',checked_in=null,
        arrival=(prior->>'arrival')::timestamptz,
        driver=(prior->>'driver')::int,
        monthly_start=(prior->>'monthly_start')::date
      where id=rid;
    end if;
  end;
$new$ || write_anchor);
end
$migration$;
