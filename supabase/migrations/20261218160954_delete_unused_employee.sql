-- Extend the existing parking operation under its lot write lock. Hosted
-- requests also pass through the existing employee session and MFA checks.
do $migration$
declare
  body text := pg_get_functiondef('gt_internal.parking_before_discounts(text,jsonb)'::regprocedure);
  anchor text := 'when op=''employee'' then';
begin
  if strpos(body,'deleteEmployee') > 0 or array_length(string_to_array(body,anchor),1) <> 2 then
    raise exception 'Review employee access handling before migrating';
  end if;
  execute replace(body,anchor,$new$
when op='deleteEmployee' then
  declare
    target_id uuid := (p->>'id')::uuid;
    target public.employees;
  begin
    if access_role is distinct from 'admin' then raise exception 'Admin required'; end if;
    if target_id = actor then raise exception 'Cannot delete your own account.'; end if;
    if reason is null or reason !~ '[^[:space:]]' or length(reason)>300 then
      raise exception 'Enter a reason of up to 300 characters.';
    end if;
    select * into target from public.employees where id=target_id for update;
    if not found or target.version is distinct from (p->>'version')::int then
      raise exception 'Employee access changed. Refresh and review the account.';
    end if;
    if p->>'confirm' is distinct from target.id::text then
      raise exception 'Confirm the employee account before deleting.';
    end if;

    -- The desktop trial has a separate login. Hosted logins are in auth.users.
    -- All changes roll back together if any record references this employee.
    if to_regclass('auth.trial_accounts') is not null then
      delete from auth.trial_accounts where id=target_id;
      if not found then raise exception 'Choose a current trial account.'; end if;
    end if;
    begin
      delete from public.employees where id=target_id;
    exception when foreign_key_violation then
      raise exception 'This employee has transactions or other linked activity. Disable access to keep their history.';
    end;
    if to_regclass('gt_internal.employee_sessions') is not null then
      delete from gt_internal.employee_sessions s where s.actor=target_id;
    end if;
    delete from auth.users where id=target_id;
    if not found then raise exception 'Login missing. Refresh and review the account.'; end if;

    insert into public.events(employee,action,details)
    values(actor,'employee',jsonb_build_object(
      'actorName',(select name from public.employees where id=actor),
      'before',to_jsonb(target),'after',null,
      'input',jsonb_build_object('id',target_id,'name',target.name,'role','deleted','reason',reason)));
    return jsonb_build_object('deleted',target_id);
  end;
$new$ || anchor);
end $migration$;
