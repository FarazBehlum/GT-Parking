-- Group leases, and customer links to one invoice, receipt or confirmation.
-- Staff actions extend the existing parking operation, so hosted requests keep
-- the employee session, MFA and lot lock checks. Customers open a link with
-- only its random code; the database stores a hash of that code.

create table public.document_links (
  id bigint generated always as identity primary key,
  token_hash bytea not null unique,
  -- A group link stores the group's first stay, which is also its group_id.
  rental integer not null references public.rentals(id),
  whole_group boolean not null default false,
  kind text not null check (kind in ('Invoice','Receipt','Confirmation')),
  period integer check (period between 1 and 1200),
  created timestamptz not null default now(),
  created_by uuid not null references public.employees(id),
  expires timestamptz not null,
  revoked timestamptz,
  revoked_by uuid references public.employees(id),
  first_opened timestamptz,
  last_opened timestamptz,
  opens integer not null default 0,
  check (expires > created),
  check (not (whole_group and kind = 'Receipt'))
);
create index document_links_rental on public.document_links(rental);
alter table public.document_links enable row level security;
revoke all on table public.document_links from public, anon, authenticated;
revoke all on sequence public.document_links_id_seq from public, anon, authenticated;

do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  rate_anchor text := 'if plan is null or plan not in (''standard'',''credit'',''monthly'') then raise exception ''Choose a group rate.''; end if;';
  link_anchor text := 'if op=''closeDay'' then';
begin
  if strpos(body,'shareLink') > 0
     or array_length(string_to_array(body,rate_anchor),1) <> 2
     or array_length(string_to_array(body,link_anchor),1) <> 2 then
    raise exception 'Review group booking and daily close handling before migrating';
  end if;
  -- Each group lease runs through the single lease checks in one transaction.
  body := replace(body,rate_anchor,
    'if plan is null or plan not in (''standard'',''credit'',''monthly'',''lease'') then raise exception ''Choose a group rate.''; end if;');
  execute replace(body,link_anchor,$new$
if op in ('shareLink','documentLinks','revokeLink') then
  declare
    link_kind text := p->>'kind';
    link_group boolean := coalesce(p->>'wholeGroup','false')='true';
    link_period int := (p->>'period')::int;
    link_stays int[];
    link_token text;
    link_row document_links;
  begin
    if rid is null or r.state='cancelled' then raise exception 'Choose a current parking stay.'; end if;
    if op='documentLinks' then
      return coalesce((select jsonb_agg(jsonb_build_object(
        'id',l.id,'kind',l.kind,'wholeGroup',l.whole_group,'period',l.period,
        'created',l.created,'createdBy',e.name,'expires',l.expires,'revoked',l.revoked,
        'firstOpened',l.first_opened,'lastOpened',l.last_opened,'opens',l.opens) order by l.id desc)
        from document_links l join employees e on e.id=l.created_by
        where (not l.whole_group and l.rental=rid)
           or (l.whole_group and r.group_id is not null and l.rental=r.group_id)),'[]'::jsonb);
    end if;
    if op='revokeLink' then
      update document_links set revoked=now(),revoked_by=actor
        where id=(p->>'link')::bigint and revoked is null
          and ((not whole_group and rental=rid) or (whole_group and rental=r.group_id))
        returning * into link_row;
      if not found then raise exception 'This link is already off. Refresh to review.'; end if;
      insert into events(employee,action,details) values(actor,'revokeLink',jsonb_build_object(
        'rental',rid,'actorName',(select name from employees where id=actor),
        'input',jsonb_build_object('link',link_row.id,'document',link_row.kind,
          'group',link_row.whole_group,'space',r.space)));
      return jsonb_build_object('link',link_row.id,'revoked',link_row.revoked);
    end if;
    if link_kind is null or link_kind not in ('Invoice','Receipt','Confirmation') then
      raise exception 'Choose an invoice, receipt or confirmation.';
    end if;
    if link_group and (r.group_id is null or link_kind='Receipt') then
      raise exception 'Choose a group invoice or confirmation.';
    end if;
    link_stays := case when link_group
      then array(select id from rentals where group_id=r.group_id and state<>'cancelled')
      else array[rid] end;
    if link_kind='Invoice' and exists(select from rentals where id=any(link_stays) and price is null) then
      raise exception 'Set an agreed price to issue an invoice.';
    end if;
    if link_period is not null and (link_kind='Confirmation' or link_period<1 or link_period>
      (select max(jsonb_array_length(months)) from rentals where id=any(link_stays))) then
      raise exception 'Choose a valid billing period.';
    end if;
    if link_kind='Receipt' and not exists(select from payments where rental=rid
      and (link_period is null or coalesce(billing_month,1)=link_period)) then
      raise exception 'Record a payment before sending a receipt.';
    end if;
    -- 32 bytes from two random UUIDs (244 random bits), as unpadded base64url.
    link_token := translate(rtrim(encode(decode(
      replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),'hex'),
      'base64'),'='),'+/','-_');
    insert into document_links(token_hash,rental,whole_group,kind,period,created_by,expires)
      values(sha256(convert_to(link_token,'UTF8')),case when link_group then r.group_id else rid end,
        link_group,link_kind,link_period,actor,now()+interval '30 days')
      returning * into link_row;
    insert into events(employee,action,details) values(actor,'shareLink',jsonb_build_object(
      'rental',rid,'actorName',(select name from employees where id=actor),'record',link_row.id,
      'input',jsonb_build_object('link',link_row.id,'document',link_kind,'group',link_group,
        'period',link_period,'space',r.space,'expires',link_row.expires)));
    return jsonb_build_object('token',link_token,'id',link_row.id,'expires',link_row.expires);
  end;
end if;
$new$ || link_anchor);
end $migration$;

-- Customers reach only this function. It lives outside the exposed and
-- internal schemas and returns the fields printed on the document.
create schema gt_links;
revoke all on schema gt_links from public;
grant usage on schema gt_links to anon, authenticated;

create function gt_links.document(token text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare
  link public.document_links;
  stays int[];
begin
  if token is null or token !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'This link is not valid. Contact GT Parking for a new one.';
  end if;
  update public.document_links l
    set opens=l.opens+1, first_opened=coalesce(l.first_opened,now()), last_opened=now()
    where l.token_hash=sha256(convert_to(token,'UTF8')) and l.revoked is null and l.expires>now()
    returning l.* into link;
  if not found then
    raise exception 'This link has expired or was turned off. Contact GT Parking for a new one.';
  end if;
  stays := case when link.whole_group
    then array(select id from public.rentals where group_id=link.rental and state<>'cancelled')
    else array(select id from public.rentals where id=link.rental and state<>'cancelled') end;
  if cardinality(stays)=0 then
    raise exception 'This document is no longer available. Contact GT Parking.';
  end if;
  return jsonb_build_object(
    'kind',link.kind,'wholeGroup',link.whole_group,'period',link.period,
    'expires',link.expires,'rental',link.rental,
    'rentals',(select jsonb_agg(jsonb_build_object(
        'id',b.id,'customer',b.customer,'vehicle',b.vehicle,'space',b.space,
        'arrival',b.arrival,'departure',b.departure,'departure_date',b.departure_date,
        'checked_in',b.checked_in,'checked_out',b.checked_out,
        'state',case when b.lease_type is not null and b.state='reserved' and b.departure<=now()
          then 'closed' else b.state end,
        'price',b.price,'rate_plan',b.rate_plan,'daily_rate',b.daily_rate,
        'billed_days',b.billed_days,'terms',b.terms,'months',b.months,
        'monthly_start',b.monthly_start,'lease_type',b.lease_type,
        'booking_name',b.booking_name,'company_name',b.company_name,
        'group_id',b.group_id,'no_show',b.no_show,
        'discounts',(select coalesce(jsonb_agg(jsonb_build_object(
          'month',x->'month','amount',x->'amount')),'[]'::jsonb)
          from jsonb_array_elements(b.discounts) x)) order by b.space,b.id)
      from public.rentals b where b.id=any(stays)),
    'customers',(select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,
        'company',c.company,'phone',c.phone,'email',c.email,
        'billing_address',c.billing_address))
      from public.customers c
      where c.id in (select customer from public.rentals where id=any(stays))),
    'vehicles',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,
        'customer',v.customer,'plate',v.plate,'trailer',v.trailer,'unit',v.unit)),'[]'::jsonb)
      from public.vehicles v
      where v.id in (select vehicle from public.rentals where id=any(stays))),
    'payments',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,
        'rental',t.rental,'amount',t.amount,'created',t.created,'method',t.method,
        'kind',t.kind,'is_advance',t.is_advance,'billing_month',t.billing_month)
        order by t.id),'[]'::jsonb)
      from public.payments t where t.rental=any(stays)));
end $$;
revoke all on function gt_links.document(text) from public, anon, authenticated;
grant execute on function gt_links.document(text) to anon, authenticated;

create function public.shared_document(token text) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select gt_links.document(token)
$$;
revoke all on function public.shared_document(text) from public, anon, authenticated;
grant execute on function public.shared_document(text) to anon, authenticated;
