-- Let staff send a customer a cancellation letter for a cancelled reservation.
-- The letter uses the cancellation date only. The staff reason stays internal.

-- When a customer's reservation was cancelled. Null for no-shows, undone
-- walk-ins and stays that are still current, which get no letter.
create or replace function gt_internal.cancelled_at(stay public.rentals)
returns timestamptz language sql stable set search_path='' as $$
  select case when stay.state='cancelled' and not coalesce(stay.no_show,false) then
    (select e.created from public.events e
      where e.details->>'rental'=stay.id::text and e.action='cancel'
      order by e.id desc limit 1)
  end
$$;
revoke all on function gt_internal.cancelled_at(public.rentals) from public,anon,authenticated;

alter table public.document_links drop constraint if exists document_links_kind_check;
alter table public.document_links add constraint document_links_kind_check
  check (kind in ('Invoice','Receipt','Confirmation','Cancellation'));

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  link_body text := pg_get_functiondef('gt_links.document(text)'::regprocedure);
  read_anchor text := '''undo_checkin'',gt_internal.checkin_undo(b,access_role))';
  stay_anchor text := 'if rid is null or r.state=''cancelled'' then raise exception ''Choose a current parking stay.''; end if;';
  kind_anchor text := 'link_kind not in (''Invoice'',''Receipt'',''Confirmation'') then';
  group_anchor text := 'if link_group and (r.group_id is null or link_kind=''Receipt'') then';
  period_anchor text := 'link_period is not null and (link_kind=''Confirmation'' or';
  one_anchor text := 'where id=link.rental and state<>''cancelled''';
  field_anchor text := '''no_show'',b.no_show';
begin
  -- The local demo replays this migration when reopening an existing database.
  if strpos(body,'cancelled_at')=0 then
    if array_length(string_to_array(body,read_anchor),1) is distinct from 2
       or array_length(string_to_array(body,stay_anchor),1) is distinct from 2
       or array_length(string_to_array(body,kind_anchor),1) is distinct from 2
       or array_length(string_to_array(body,group_anchor),1) is distinct from 2
       or array_length(string_to_array(body,period_anchor),1) is distinct from 2 then
      raise exception 'Review the document link implementation before migrating';
    end if;
    body := replace(body,read_anchor,
      '''undo_checkin'',gt_internal.checkin_undo(b,access_role),''cancelled_at'',gt_internal.cancelled_at(b))');
    body := replace(body,stay_anchor,$new$if rid is null
       or (r.state='cancelled' and gt_internal.cancelled_at(r) is null)
       or (op='shareLink' and r.state='cancelled' and link_kind is distinct from 'Cancellation') then
      raise exception 'Choose a current parking stay.';
    end if;
    if op='shareLink' and link_kind='Cancellation' and r.state<>'cancelled' then
      raise exception 'Cancel the reservation before sending a cancellation letter.';
    end if;$new$);
    body := replace(body,kind_anchor,'link_kind not in (''Invoice'',''Receipt'',''Confirmation'',''Cancellation'') then');
    body := replace(body,group_anchor,'if link_group and (r.group_id is null or link_kind in (''Receipt'',''Cancellation'')) then');
    execute replace(body,period_anchor,'link_period is not null and (link_kind in (''Confirmation'',''Cancellation'') or');
  end if;
  -- An invoice or confirmation link still closes once the stay is cancelled.
  if strpos(link_body,'cancelled_at')=0 then
    if array_length(string_to_array(link_body,one_anchor),1) is distinct from 2
       or array_length(string_to_array(link_body,field_anchor),1) is distinct from 2 then
      raise exception 'Review the customer link implementation before migrating';
    end if;
    link_body := replace(link_body,one_anchor,
      'where id=link.rental and (state=''cancelled'')=(link.kind=''Cancellation'')');
    execute replace(link_body,field_anchor,field_anchor||',''cancelled_at'',gt_internal.cancelled_at(b)');
  end if;
end
$migration$;
