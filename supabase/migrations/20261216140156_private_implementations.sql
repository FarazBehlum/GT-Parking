-- The Data API exposes only invoker wrappers. Keep gt_internal out of exposed schemas.
create schema gt_internal;
revoke all on schema gt_internal from public, anon, authenticated;
grant usage on schema gt_internal to authenticated;
-- The original parking implementation resolves table names in public.
revoke create on schema public from public, anon, authenticated;

alter function public.parking(text,jsonb) set schema gt_internal;
revoke all on function gt_internal.parking(text,jsonb) from public, anon;
grant execute on function gt_internal.parking(text,jsonb) to authenticated;
create function public.parking(op text, p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select gt_internal.parking($1,$2)
$$;
revoke all on function public.parking(text,jsonb) from public, anon;
grant execute on function public.parking(text,jsonb) to authenticated;

alter function public.inspect_lot(text,jsonb) set schema gt_internal;
revoke all on function gt_internal.inspect_lot(text,jsonb) from public, anon;
grant execute on function gt_internal.inspect_lot(text,jsonb) to authenticated;
create function public.inspect_lot(op text, p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select gt_internal.inspect_lot($1,$2)
$$;
revoke all on function public.inspect_lot(text,jsonb) from public, anon;
grant execute on function public.inspect_lot(text,jsonb) to authenticated;

alter function public.lot_reports(text,jsonb) set schema gt_internal;
revoke all on function gt_internal.lot_reports(text,jsonb) from public, anon;
grant execute on function gt_internal.lot_reports(text,jsonb) to authenticated;
create function public.lot_reports(op text, p jsonb default '{}') returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select gt_internal.lot_reports($1,$2)
$$;
revoke all on function public.lot_reports(text,jsonb) from public, anon;
grant execute on function public.lot_reports(text,jsonb) to authenticated;

alter function public.team_activity(text,jsonb) set schema gt_internal;
revoke all on function gt_internal.team_activity(text,jsonb) from public, anon;
grant execute on function gt_internal.team_activity(text,jsonb) to authenticated;
create function public.team_activity(op text, p jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = '' as $$
  select gt_internal.team_activity($1,$2)
$$;
revoke all on function public.team_activity(text,jsonb) from public, anon;
grant execute on function public.team_activity(text,jsonb) to authenticated;

alter function public.lot_performance(text,jsonb) set schema gt_internal;
revoke all on function gt_internal.lot_performance(text,jsonb) from public, anon;
grant execute on function gt_internal.lot_performance(text,jsonb) to authenticated;
create function public.lot_performance(op text, p jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = '' as $$
  select gt_internal.lot_performance($1,$2)
$$;
revoke all on function public.lot_performance(text,jsonb) from public, anon;
grant execute on function public.lot_performance(text,jsonb) to authenticated;
