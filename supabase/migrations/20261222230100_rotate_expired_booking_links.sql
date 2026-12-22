-- Rotate unsuccessful cancellations without changing inventory or payment state.
alter table gt_internal.online_bookings add column cleanup_retry_at timestamptz;
create index online_cleanup_due on gt_internal.online_bookings
  (coalesce(cleanup_retry_at, expires), token)
  where state='pending' and link_id is not null;

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.online_booking(text,jsonb)'::regprocedure);
  old_query text := $old$return coalesce((select jsonb_agg(jsonb_build_object('link',q.link_id,'order',q.order_id)) from
      (select link_id,order_id from gt_internal.online_bookings
       where state='pending' and expires<=now() and link_id is not null order by expires limit 25) q),'[]'::jsonb);$old$;
  new_query text := $new$declare batch jsonb; begin
      with due as (
        select token from gt_internal.online_bookings
        where state='pending' and link_id is not null and expires<=now()
          and coalesce(cleanup_retry_at, expires)<=now()
        order by coalesce(cleanup_retry_at, expires), token
        limit 25 for update skip locked
      ), claimed as (
        update gt_internal.online_bookings b
        set cleanup_retry_at=now()+interval '5 minutes'
        from due where b.token=due.token
        returning b.link_id,b.order_id
      )
      select coalesce(jsonb_agg(jsonb_build_object('link',link_id,'order',order_id)),'[]'::jsonb)
      into batch from claimed;
      return batch; end;$new$;
begin
  if strpos(body,old_query)=0 then raise exception 'Unexpected online booking cleanup query'; end if;
  execute replace(body,old_query,new_query);
end
$migration$;
