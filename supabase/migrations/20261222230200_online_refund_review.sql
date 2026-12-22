-- A Square payment can remain COMPLETED after a partial or full refund.
-- Track the largest cumulative refund observed on a confirmed stay. Zero
-- means the payment has a refund reference, but no settled amount yet.
alter table gt_internal.online_bookings
  add column refund_alert_cents bigint check (refund_alert_cents >= 0);

-- Keep the service-only RPC, existing lock order and earlier cleanup changes.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure);
  paid_branch text := $old$elsif op='paid' and pid is not null then$old$;
  repeated text := $old$if h.payment_id=pid then return jsonb_build_object('state',h.state); end if;$old$;
  eligibility text := $old$if h.state<>'pending' or h.expires<=paid_at$old$;
  message text := $old$'. No space was confirmed. Check Square before rebooking or refunding.'$old$;
begin
  if strpos(body,paid_branch)=0 or strpos(body,repeated)=0
     or strpos(body,eligibility)=0 or strpos(body,message)=0 then
    raise exception 'Unexpected online payment handler';
  end if;
  body := replace(body,paid_branch,$new$elsif op in ('paid','refunded') and pid is not null then$new$);
  body := replace(body,repeated,$new$if h.payment_id=pid then
      if op='refunded' and h.state='confirmed'
         and (p->>'refunded_cents')::bigint > coalesce(h.refund_alert_cents,-1) then
        update gt_internal.online_bookings set refund_alert_cents=(p->>'refunded_cents')::bigint
          where token=h.token;
        insert into public.desk_items(kind,employee,note) values('handover',h.actor,
          'Check Square refund for online payment '||pid||' on reservation '||h.rental||
          '. Compare Square with the folio before making changes. The stay and advance are unchanged.');
      end if;
      return jsonb_build_object('state',h.state);
    end if;$new$);
  body := replace(body,eligibility,$new$if op='refunded' or h.state<>'pending' or h.expires<=paid_at$new$);
  body := replace(body,message,$new$case when op='refunded'
          then '. Square reports refund activity. No space was confirmed. Check the refund before taking any action.'
          else '. No space was confirmed. Check Square before rebooking or refunding.' end$new$);
  execute body;
end
$migration$;
