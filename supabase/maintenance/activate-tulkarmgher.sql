-- Run once as postgres AFTER deploying the matching app and banning retired logins.
-- The existing generic point is the active staff queue. Keep the original accounting source.
begin;
do $cutover$
declare
  staff uuid;
  sig text;
  before_def text;
  after_def text;
  point constant text := 'من نقطة الاستلام';
  staff_email constant text := 'tulkarmgher@she-store.com';
  scope_check text;
begin
  select id into strict staff from auth.users
  where lower(email)=staff_email and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until <= now());
  if exists(select 1 from public.user_roles where user_id=staff and role is distinct from 'pickup') then
    raise exception 'Unexpected existing role; stopping';
  end if;
  if exists(select 1 from public.user_roles r join auth.users u on u.id=r.user_id
    where lower(u.email) in ('maryamti@she-store.com','nablus@she-store.com')
      and (r.role is distinct from 'pickup' or coalesce(u.banned_until,now()) <= now())) then
    raise exception 'Ban the two retired pickup accounts in Auth first. Do not delete their history.';
  end if;
  if exists (select from public.purchases where not collected and pickup_point in
    ('من نقطة الاستلام - مريمتي','نقطة استلام نابلس','من نقطة الاستلام - La Aura'))
    or exists (select from public.instant_pickups where not collected and pickup_point='نقطة استلام نابلس')
    or exists (select from public.purchase_payments where remitted_at is null and cancelled_at is null
      and pickup_point in ('من نقطة الاستلام - مريمتي','نقطة استلام نابلس','من نقطة الاستلام - La Aura')) then
    raise exception 'Outstanding retired-location records: review before switching';
  end if;
  if public.home_cash_receipt_source(point) is distinct from 'maryamti' then
    raise exception 'Unexpected accounting source';
  end if;

  -- Patch only location checks, retaining live RPC bodies, grants and financial safeguards.
  foreach sig in array array['public.can_access_instant_pickup(text)',
    'public.can_read_purchase_payments(text)',
    'public.confirm_pickup_staff_receipt(uuid,uuid,boolean)',
    'public.set_purchase_received(uuid,boolean)']
  loop
    before_def := pg_get_functiondef(sig::regprocedure);
    if sig like 'public.can_access%' then
      after_def := regexp_replace(before_def,
        $re$when r\.role = 'pickup' and lower\(u\.email\) = 'nablus@she-store\.com' then p_pickup_point = 'نقطة استلام نابلس'\s+when r\.role = 'pickup' and lower\(u\.email\) = 'maryamti@she-store\.com' then p_pickup_point = 'من نقطة الاستلام'$re$,
        format('when r.role = ''pickup'' and u.id = %L::uuid and lower(u.email) = %L then p_pickup_point = %L',staff,staff_email,point));
    elsif sig like 'public.can_read%' then
      after_def := regexp_replace(before_def,
        $re$when r\.role='pickup' and lower\(u\.email\)='maryamti@she-store\.com' then public\.home_cash_receipt_source\(p_point\)='maryamti'\s+when r\.role='pickup' and lower\(u\.email\)='nablus@she-store\.com' then public\.home_cash_receipt_source\(p_point\)='nablus'$re$,
        format('when r.role=''pickup'' and u.id=%L::uuid and lower(u.email)=%L then p_point=%L',staff,staff_email,point));
    else
      scope_check := format('auth.uid()=%L::uuid and actor_email=%L and ',staff,staff_email);
      if sig like 'public.confirm%' then
        after_def := regexp_replace(before_def,
          $re$\(actor_email='maryamti@she-store\.com' and source='maryamti'\)\s+or \(actor_email='nablus@she-store\.com' and source='nablus'\)$re$,
          scope_check || format('(target->>''pickup_point'')=%L',point));
      else
        after_def := regexp_replace(before_def,
          $re$\(actor_role = 'pickup' and actor_email = 'maryamti@she-store\.com' and source = 'maryamti'\)\s+or \(actor_role = 'pickup' and actor_email = 'nablus@she-store\.com' and source = 'nablus'\)$re$,
          '(actor_role = ''pickup'' and ' || scope_check || format('saved.pickup_point=%L)',point));
      end if;
    end if;
    if after_def = before_def or after_def like '%maryamti@%' or after_def like '%nablus@%' then
      raise exception 'Unexpected definition for %, no changes applied',sig;
    end if;
    execute after_def;
  end loop;

  insert into public.user_roles(user_id,role) values(staff,'pickup')
  on conflict(user_id) do nothing;
  if not exists(select from public.user_roles where user_id=staff and role='pickup') then
    raise exception 'Could not confirm pickup role';
  end if;
end;
$cutover$;
notify pgrst, 'reload schema';
commit;

select u.email,r.role from auth.users u join public.user_roles r on u.id=r.user_id
where lower(u.email)='tulkarmgher@she-store.com';
