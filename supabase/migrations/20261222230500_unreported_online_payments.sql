-- Never lose sight of money Square has taken (D-095).
-- 1. A notification that arrives after guest details were cleared goes to
--    staff review. It used to fail on the empty name and leave no trace.
-- 2. Cleanup can report a paid order whose notification never arrived. It
--    leaves one shift note and does not confirm a stay or post an advance.
alter table gt_internal.online_bookings add column unreported_payment text;

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure);
  eligibility text := $old$if op='refunded' or h.state<>'pending' or h.expires<=paid_at$old$;
  paid_branch text := $old$elsif op in ('paid','refunded') and pid is not null then$old$;
begin
  if strpos(body,eligibility)=0 or strpos(body,paid_branch)=0 then
    raise exception 'Unexpected online payment handler';
  end if;
  body := replace(body,eligibility,
    $new$if op='refunded' or h.state<>'pending' or h.guest='{}'::jsonb or h.expires<=paid_at$new$);
  body := replace(body,paid_branch,$new$elsif op='unreported' and pid is not null then
    -- Allow ten minutes for a delayed notification before telling staff.
    update gt_internal.online_bookings set unreported_payment=pid
      where order_id=p->>'order' and state='pending' and payment_id is null
        and unreported_payment is null and expires<=now()-interval '10 minutes'
      returning * into h;
    if not found then return '{"reported":false}'::jsonb; end if;
    insert into public.desk_items(kind,employee,note) values('handover',h.actor,
      'Square shows payment '||pid||' for '||h.first_day||
      ', but its verified notification has not arrived. No space was confirmed. '||
      'Check Square and the reservations list before rebooking or refunding.');
    return '{"reported":true}'::jsonb;
  elsif op in ('paid','refunded') and pid is not null then$new$);
  execute body;
end
$migration$;
