begin;

alter table public.orders
  add column if not exists purchase_stage text,
  add column if not exists legacy_spent_amount numeric(14,2),
  add column if not exists gift_card_amount numeric(14,2),
  add column if not exists additional_spending_amount numeric(14,2),
  add column if not exists legacy_postal_fee numeric(14,2),
  add column if not exists postal_fee_source text,
  add column if not exists postal_cash_transaction_id uuid references public.home_cash_transactions(id) on delete set null;
alter table public.orders add column if not exists misc_deduction numeric(14,2) not null default 0;

-- Preserve historical totals as-is; their original cost breakdown is unknown.
do $backfill$
declare mode_before text;
begin
  select tgenabled into mode_before from pg_trigger
    where tgrelid='public.orders'::regclass and tgname='order-hook' and not tgisinternal;
  if mode_before in ('O','A','R') then
    alter table public.orders disable trigger "order-hook";
  end if;
update public.orders set
  legacy_spent_amount = coalesce(spent_amount,0),
  legacy_postal_fee = coalesce(postal_fee,0),
  purchase_stage = case
    when coalesce(placed_at_pickup,false) then 'at_pickup'
    when coalesce(arrived,false) then 'arrived'
    else 'pending'
  end
where purchase_stage is null or legacy_spent_amount is null or legacy_postal_fee is null;
  if mode_before='O' then alter table public.orders enable trigger "order-hook";
  elsif mode_before='A' then alter table public.orders enable always trigger "order-hook";
  elsif mode_before='R' then alter table public.orders enable replica trigger "order-hook";
  end if;
end;
$backfill$;
alter table public.orders alter column purchase_stage set default 'preparing';
alter table public.orders alter column purchase_stage set not null;
alter table public.orders alter column legacy_spent_amount set default 0;
alter table public.orders alter column legacy_spent_amount set not null;
alter table public.orders alter column legacy_postal_fee set default 0;
alter table public.orders alter column legacy_postal_fee set not null;

alter table public.orders drop constraint if exists orders_purchase_stage_check;
alter table public.orders add constraint orders_purchase_stage_check
  check (purchase_stage in ('pending','preparing','waiting','arrived','at_pickup'));
alter table public.orders drop constraint if exists orders_stage_costs_check;
alter table public.orders add constraint orders_stage_costs_check check (
  (gift_card_amount is null or (gift_card_amount >= 0 and gift_card_amount::text not in ('NaN','Infinity','-Infinity')))
  and (additional_spending_amount is null or (additional_spending_amount >= 0 and additional_spending_amount::text not in ('NaN','Infinity','-Infinity')))
  and (legacy_spent_amount >= 0 and legacy_spent_amount::text not in ('NaN','Infinity','-Infinity'))
  and (legacy_postal_fee >= 0 and legacy_postal_fee::text not in ('NaN','Infinity','-Infinity'))
  and (postal_fee_source is null or postal_fee_source in ('home','card'))
);

alter table public.home_cash_transactions
  add column if not exists order_id uuid references public.orders(id) on delete set null;
create table if not exists public.order_lifecycle_operations (
  request_id uuid primary key,
  order_id uuid not null references public.orders(id) on delete restrict,
  requested_stage text not null,
  payload jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references auth.users(id) on delete set null,
  actor_email text
);
create table if not exists public.order_stage_cost_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.order_lifecycle_operations(request_id) on delete restrict,
  sequence smallint not null,
  order_id uuid not null references public.orders(id) on delete restrict,
  stage text not null check (stage in ('waiting','arrived','misc')),
  event_type text not null check (event_type in ('recorded','corrected','reversed','reinstated')),
  gift_card_amount numeric(14,2),
  additional_spending_amount numeric(14,2),
  amount_delta numeric(14,2) not null,
  payment_source text check (payment_source is null or payment_source in ('home','card')),
  reverses_event_id uuid references public.order_stage_cost_events(id),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references auth.users(id) on delete set null,
  actor_email text,
  unique(request_id,sequence)
);
create index if not exists order_stage_cost_events_order_idx
  on public.order_stage_cost_events(order_id,created_at desc,id desc);
alter table public.order_lifecycle_operations enable row level security;
alter table public.order_stage_cost_events enable row level security;
revoke all on public.order_lifecycle_operations, public.order_stage_cost_events from anon, authenticated;
grant select on public.order_lifecycle_operations, public.order_stage_cost_events to authenticated;
drop policy if exists order_lifecycle_operations_admin_read on public.order_lifecycle_operations;
create policy order_lifecycle_operations_admin_read on public.order_lifecycle_operations
  for select to authenticated using (public.is_admin());
drop policy if exists order_stage_cost_events_admin_read on public.order_stage_cost_events;
create policy order_stage_cost_events_admin_read on public.order_stage_cost_events
  for select to authenticated using (public.is_admin());

create or replace function public.transition_order_lifecycle(
  p_order_id uuid,
  p_request_id uuid,
  p_next_stage text,
  p_gift_card numeric default null,
  p_additional_spending numeric default null,
  p_postal_fee numeric default null,
  p_postal_source text default null,
  p_reverse_costs boolean default false,
  p_confirm_source_change boolean default false,
  p_edit_costs boolean default false,
  p_misc_deduction numeric default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders%rowtype;
  old_stage text;
  placement_only boolean;
  saved_payload jsonb;
  saved_order_id uuid;
  actor text;
  request_payload jsonb;
  seq smallint := 0;
  gift numeric(14,2);
  additional numeric(14,2);
  fee numeric(14,2);
  supplier_delta numeric(14,2) := 0;
  postal_delta numeric(14,2) := 0;
  current_cash numeric(14,2);
  cash_amount numeric(14,2);
  old_postal_amount numeric(14,2);
  cash_delta numeric(14,2);
  old_postal_source text;
  cash_tx public.home_cash_transactions%rowtype;
  cash_tx_id uuid;
  source_changed boolean := false;
  event_kind text;
  misc_delta numeric(14,2) := 0;
begin
  if not coalesce(public.is_admin(),false) or not exists(
    select 1 from auth.users u where u.id=auth.uid() and lower(u.email)='rahaf@she-store.com'
  ) then
    raise exception 'إجراء مراحل الطلب والتكاليف متاح لرهف فقط' using errcode='42501';
  end if;
  if p_order_id is null or p_request_id is null or p_next_stage is null or p_next_stage not in ('preparing','waiting','arrived','at_pickup') then
    raise exception 'بيانات انتقال الطلب غير صحيحة';
  end if;
  if p_reverse_costs is null or p_confirm_source_change is null or p_edit_costs is null then raise exception 'اختيار التراجع مطلوب'; end if;

  request_payload := jsonb_build_object('stage',p_next_stage,'gift',p_gift_card,'additional',p_additional_spending,
    'postal',p_postal_fee,'source',p_postal_source,'reverse',p_reverse_costs,'source_change',p_confirm_source_change,
    'edit_costs',p_edit_costs,'misc',p_misc_deduction);
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  select payload,order_id into saved_payload,saved_order_id from public.order_lifecycle_operations where request_id=p_request_id;
  if found then
    if saved_order_id is distinct from p_order_id or saved_payload is distinct from request_payload then raise exception 'معرّف العملية مستخدم بطلب مختلف'; end if;
    return (select to_jsonb(x) from public.orders x where x.id=p_order_id);
  end if;

  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if exists(select 1 from public.purchases where order_id=o.id and collected) and not p_edit_costs
    and not (o.arrived and not o.placed_at_pickup and p_next_stage='at_pickup'
      and not p_reverse_costs and p_gift_card is null and p_additional_spending is null and p_misc_deduction is null
      and p_postal_source is not distinct from o.postal_fee_source
      and p_postal_fee is not distinct from (case when o.postal_fee_source is not null then o.postal_fee end)
      and exists(select from public.purchases where order_id=o.id and not collected)) then
    raise exception 'لا يمكن تغيير مرحلة طلب يحتوي مشتريات محصلة';
  end if;
  old_stage := case when coalesce(o.placed_at_pickup,false) then 'at_pickup'
    when coalesce(o.arrived,false) then 'arrived' else coalesce(o.purchase_stage,'preparing') end;
  if old_stage='preparing' and p_next_stage in ('arrived','at_pickup') then
    raise exception 'يجب تسجيل مرحلة الشراء قبل وصول الطلب';
  end if;
  if p_edit_costs and (p_reverse_costs or p_next_stage<>old_stage) then
    raise exception 'تعديل التكاليف لا يغيّر مرحلة الطلب ولا يعكس المصاريف';
  end if;
  if p_misc_deduction is not null then
    if p_misc_deduction<0 or p_misc_deduction::text in ('NaN','Infinity','-Infinity') then raise exception 'قيمة الخربشات غير صحيحة'; end if;
    misc_delta := round(p_misc_deduction,2)-coalesce(o.misc_deduction,0);
  end if;
  if p_next_stage='at_pickup' and old_stage not in ('arrived','at_pickup') then raise exception 'Arrival required'; end if;
  if o.legacy_spent_amount>0 and (p_gift_card is not null or p_additional_spending is not null) then
    raise exception 'Historical supplier cost already recorded';
  end if;
  if o.legacy_postal_fee>0 and (p_postal_fee is not null or p_postal_source is not null) then
    raise exception 'Historical postage already recorded';
  end if;
  if p_next_stage='waiting' and o.legacy_spent_amount=0 and (p_gift_card is null or p_additional_spending is null
    or p_gift_card<0 or p_additional_spending<0
    or p_gift_card::text in ('NaN','Infinity','-Infinity') or p_additional_spending::text in ('NaN','Infinity','-Infinity')) then
    raise exception 'أدخلي مبلغ جيفت كارد ومصروف إضافي صالح';
  end if;
  placement_only := old_stage='arrived' and p_next_stage='at_pickup'
    and not p_reverse_costs and not p_edit_costs and not p_confirm_source_change
    and p_gift_card is null and p_additional_spending is null and p_misc_deduction is null
    and p_postal_fee is null and p_postal_source is null and o.postal_fee_source is null
    and o.postal_fee=0 and o.legacy_postal_fee=0;
  if not coalesce(placement_only,false) and p_next_stage in ('arrived','at_pickup') and o.legacy_postal_fee=0 and (p_postal_fee is null or p_postal_fee<0
    or p_postal_fee::text in ('NaN','Infinity','-Infinity') or p_postal_source is null
    or p_postal_source not in ('home','card')) then
    raise exception 'أدخلي رسوم البريد ومصدر الدفع';
  end if;

  perform 1 from public.home_cash_account where id=1 for update;
  if not found and p_next_stage in ('arrived','at_pickup') and p_postal_source='home' and coalesce(p_postal_fee,0)>0 then
    raise exception 'تتبع مصاري البيت غير متاح';
  end if;
  select email into actor from auth.users where id=auth.uid();
  insert into public.order_lifecycle_operations(request_id,order_id,requested_stage,payload,created_by,actor_email)
    values(p_request_id,o.id,p_next_stage,request_payload,auth.uid(),actor);

  perform set_config('she.lifecycle_request',p_request_id::text,true);
  if p_misc_deduction is not null and misc_delta<>0 then
    seq := seq+1;
    insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,amount_delta,created_by,actor_email)
      values(p_request_id,seq,o.id,'misc','corrected',misc_delta,auth.uid(),actor);
    update public.orders set misc_deduction=round(p_misc_deduction,2) where id=o.id;
  end if;

  old_postal_source := o.postal_fee_source;
  old_postal_amount := case when o.postal_fee_source is null then 0
    else greatest(0,coalesce(o.postal_fee,0)-o.legacy_postal_fee) end;
  if p_reverse_costs then
    if p_next_stage='preparing' and coalesce(o.gift_card_amount,0)+coalesce(o.additional_spending_amount,0)>0 then
      seq := seq+1;
      insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,gift_card_amount,
        additional_spending_amount,amount_delta,payment_source,created_by,actor_email)
      values(p_request_id,seq,o.id,'waiting','reversed',o.gift_card_amount,o.additional_spending_amount,
        -(coalesce(o.gift_card_amount,0)+coalesce(o.additional_spending_amount,0)),'card',auth.uid(),actor);
    end if;
    if p_next_stage in ('preparing','waiting') and old_postal_source is not null then
      if old_postal_source='home' and o.postal_cash_transaction_id is not null then
        select * into cash_tx from public.home_cash_transactions where id=o.postal_cash_transaction_id and kind='expense';
        if found and not exists(select 1 from public.home_cash_transactions where reverses_id=cash_tx.id) then
          insert into public.home_cash_transactions(kind,amount,category,quantity,source,order_id,order_name,note,reverses_id,created_by,actor_email)
            values('expense_reversal',-cash_tx.amount,cash_tx.category,cash_tx.quantity,'home',o.id,o.order_name,
              'عكس رسوم البريد عند التراجع عن المرحلة',cash_tx.id,auth.uid(),actor);
        end if;
      end if;
      seq := seq+1;
      insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,amount_delta,payment_source,created_by,actor_email)
        values(p_request_id,seq,o.id,'arrived','reversed',-old_postal_amount,old_postal_source,auth.uid(),actor);
      if o.postal_fee is distinct from o.legacy_postal_fee then
        update public.orders set postal_fee=legacy_postal_fee,postal_fee_source=null,postal_cash_transaction_id=null where id=o.id;
      else
        update public.orders set postal_fee_source=null,postal_cash_transaction_id=null where id=o.id;
      end if;
      o.postal_fee := o.legacy_postal_fee;
      o.postal_fee_source := null;
      o.postal_cash_transaction_id := null;
    end if;
    if p_next_stage='preparing' then
      if o.gift_card_amount is not null and o.spent_amount is distinct from o.legacy_spent_amount then
        update public.orders set gift_card_amount=null,additional_spending_amount=null,spent_amount=legacy_spent_amount where id=o.id;
      elsif o.gift_card_amount is not null then
        update public.orders set gift_card_amount=null,additional_spending_amount=null where id=o.id;
      end if;
      o.gift_card_amount := null;
      o.additional_spending_amount := null;
    end if;
  end if;

  if p_next_stage='waiting' then
    if o.legacy_spent_amount=0 then
    gift := round(p_gift_card,2);
    additional := round(p_additional_spending,2);
    supplier_delta := gift+additional-coalesce(o.gift_card_amount,0)-coalesce(o.additional_spending_amount,0);
    if gift is distinct from o.gift_card_amount or additional is distinct from o.additional_spending_amount then
      seq := seq+1;
      event_kind := case when o.gift_card_amount is null then 'recorded' else 'corrected' end;
      insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,gift_card_amount,
        additional_spending_amount,amount_delta,payment_source,created_by,actor_email)
      values(p_request_id,seq,o.id,'waiting',event_kind,gift,additional,supplier_delta,'card',auth.uid(),actor);
    end if;
    end if;
  elsif p_next_stage in ('arrived','at_pickup') and not coalesce(placement_only,false) then
    if p_gift_card is not null or p_additional_spending is not null then
      if p_gift_card is null or p_additional_spending is null or p_gift_card<0 or p_additional_spending<0
        or p_gift_card::text in ('NaN','Infinity','-Infinity') or p_additional_spending::text in ('NaN','Infinity','-Infinity') then
        raise exception 'أدخلي مبلغ جيفت كارد ومصروف إضافي صالح';
      end if;
      gift := round(p_gift_card,2);
      additional := round(p_additional_spending,2);
      supplier_delta := gift+additional-coalesce(o.gift_card_amount,0)-coalesce(o.additional_spending_amount,0);
      if gift is distinct from o.gift_card_amount or additional is distinct from o.additional_spending_amount then
        seq := seq+1;
        insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,gift_card_amount,
          additional_spending_amount,amount_delta,payment_source,created_by,actor_email)
        values(p_request_id,seq,o.id,'waiting',case when o.gift_card_amount is null then 'recorded' else 'corrected' end,
          gift,additional,supplier_delta,'card',auth.uid(),actor);
      end if;
    end if;
    fee := round(p_postal_fee,2);
    if o.legacy_postal_fee=0 then
    source_changed := o.postal_fee_source is not null and o.postal_fee_source<>p_postal_source;
    if source_changed and not p_confirm_source_change then raise exception 'تغيير مصدر رسوم البريد يتطلب تأكيد التراجع وإعادة التسجيل'; end if;
    postal_delta := fee-old_postal_amount;
    if source_changed then
      seq:=seq+1;
      insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,amount_delta,payment_source,created_by,actor_email)
      values(p_request_id,seq,o.id,'arrived','reversed',-old_postal_amount,old_postal_source,auth.uid(),actor);
      postal_delta:=fee;
    end if;
    cash_delta := (case when old_postal_source='home' then old_postal_amount else 0 end)
      - (case when p_postal_source='home' then fee else 0 end);
    if p_postal_source='home' and (cash_delta<>0 or source_changed or o.postal_fee_source is null) then
      if old_postal_source='home' and o.postal_cash_transaction_id is not null then
        select * into cash_tx from public.home_cash_transactions where id=o.postal_cash_transaction_id and kind='expense';
        if found and not exists(select 1 from public.home_cash_transactions where reverses_id=cash_tx.id) then
          insert into public.home_cash_transactions(kind,amount,category,quantity,source,order_id,order_name,note,reverses_id,created_by,actor_email)
            values('expense_reversal',-cash_tx.amount,cash_tx.category,cash_tx.quantity,'home',o.id,o.order_name,
              'عكس رسوم البريد قبل إعادة التسجيل',cash_tx.id,auth.uid(),actor);
        end if;
      end if;
      if fee>0 then
        select coalesce(sum(amount),0) into current_cash from public.home_cash_transactions;
        if cash_delta<0 and current_cash<fee then raise exception 'رصيد مصاري البيت غير كافٍ لرسوم البريد'; end if;
        insert into public.home_cash_transactions(kind,amount,category,quantity,source,order_id,order_name,note,created_by,actor_email)
          values('expense',-fee,'postal_delivery',1,'home',o.id,o.order_name,'رسوم بريد الطلب',auth.uid(),actor)
          returning id into cash_tx_id;
      else cash_tx_id := null;
      end if;
    elsif old_postal_source='home' and o.postal_cash_transaction_id is not null and (source_changed or fee<>old_postal_amount) then
      select * into cash_tx from public.home_cash_transactions where id=o.postal_cash_transaction_id and kind='expense';
      if found and not exists(select 1 from public.home_cash_transactions where reverses_id=cash_tx.id) then
        insert into public.home_cash_transactions(kind,amount,category,quantity,source,order_id,order_name,note,reverses_id,created_by,actor_email)
          values('expense_reversal',-cash_tx.amount,cash_tx.category,cash_tx.quantity,'home',o.id,o.order_name,
            'عكس رسوم البريد قبل تغيير مصدر الدفع',cash_tx.id,auth.uid(),actor);
      end if;
      cash_tx_id := null;
    else
      cash_tx_id := o.postal_cash_transaction_id;
    end if;
    if cash_delta<0 and p_postal_source<>'home' then
      select coalesce(sum(amount),0) into current_cash from public.home_cash_transactions;
      if current_cash < -cash_delta then raise exception 'رصيد مصاري البيت غير كافٍ لرسوم البريد'; end if;
    end if;
    if p_postal_source='card' then
      cash_tx_id := null;
    end if;
    if fee<>old_postal_amount or o.postal_fee_source is null or source_changed then
      seq := seq+1;
      insert into public.order_stage_cost_events(request_id,sequence,order_id,stage,event_type,amount_delta,payment_source,created_by,actor_email)
        values(p_request_id,seq,o.id,'arrived',case when source_changed or o.postal_fee_source is null then 'recorded' else 'corrected' end,
          postal_delta,p_postal_source,auth.uid(),actor);
    end if;
    if o.postal_fee is distinct from fee then
      update public.orders set postal_fee=fee,postal_fee_source=p_postal_source,postal_cash_transaction_id=cash_tx_id where id=o.id;
    elsif (o.postal_fee_source,o.postal_cash_transaction_id) is distinct from (p_postal_source,cash_tx_id) then
      update public.orders set postal_fee_source=p_postal_source,postal_cash_transaction_id=cash_tx_id where id=o.id;
    end if;
    end if;
  end if;
  -- UPDATE OF triggers inspect the target list, not the resulting values.
  if p_next_stage<>'preparing' and p_gift_card is not null then
    if o.spent_amount is distinct from gift+additional then
      update public.orders set gift_card_amount=gift,additional_spending_amount=additional,spent_amount=gift+additional where id=o.id;
    elsif (o.gift_card_amount,o.additional_spending_amount) is distinct from (gift,additional) then
      update public.orders set gift_card_amount=gift,additional_spending_amount=additional where id=o.id;
    end if;
  end if;
  if old_stage<>p_next_stage then
    if coalesce(o.arrived,false)<>(p_next_stage in ('arrived','at_pickup'))
       or coalesce(o.placed_at_pickup,false)<>(p_next_stage='at_pickup') then
      update public.orders set purchase_stage=p_next_stage,arrived=p_next_stage in ('arrived','at_pickup'),
        placed_at_pickup=p_next_stage='at_pickup',
        placed_at_pickup_at=case when p_next_stage='at_pickup' then coalesce(placed_at_pickup_at,clock_timestamp()) end where id=o.id;
    else
      update public.orders set purchase_stage=p_next_stage where id=o.id;
    end if;
  end if;
  perform set_config('she.lifecycle_request','',true);
  return (select to_jsonb(x) from public.orders x where x.id=o.id);
end;
$$;
revoke all on function public.transition_order_lifecycle(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric) from public,anon,authenticated;
grant execute on function public.transition_order_lifecycle(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric) to authenticated;

notify pgrst,'reload schema';
-- Only the security-definer lifecycle function may change managed costs.
create or replace function public.guard_lifecycle_costs() returns trigger
language plpgsql security definer set search_path='' as $guard$
begin
  if exists(select from public.order_lifecycle_operations op
    where op.request_id=nullif(current_setting('she.lifecycle_request',true),'')::uuid
      and op.created_by=auth.uid() and op.xmin::text=pg_current_xact_id()::text
      and op.order_id=case when tg_table_name='orders' then new.id else (to_jsonb(new)->>'order_id')::uuid end)
    then return new; end if;
  if tg_table_name='home_cash_transactions' then
    if new.reverses_id is not null and exists(select from public.orders where postal_cash_transaction_id=new.reverses_id) then
      raise exception 'Reverse postage through order costs';
    end if;
    return new;
  end if;
  if tg_op='INSERT' then
    if new.purchase_stage<>'preparing' or new.gift_card_amount is not null or new.additional_spending_amount is not null
      or new.postal_fee_source is not null or new.postal_cash_transaction_id is not null then raise exception 'Invalid initial costs'; end if;
    new.legacy_spent_amount:=coalesce(new.spent_amount,0);
    new.legacy_postal_fee:=coalesce(new.postal_fee,0);
    return new;
  end if;
  if (new.legacy_spent_amount,new.legacy_postal_fee,new.purchase_stage,new.gift_card_amount,new.additional_spending_amount,
      new.postal_fee_source,new.postal_cash_transaction_id)
    is distinct from (old.legacy_spent_amount,old.legacy_postal_fee,old.purchase_stage,old.gift_card_amount,old.additional_spending_amount,
      old.postal_fee_source,old.postal_cash_transaction_id) then raise exception 'Use lifecycle RPC'; end if;
  if (new.spent_amount,new.postal_fee,new.arrived,new.placed_at_pickup)
    is distinct from (old.spent_amount,old.postal_fee,old.arrived,old.placed_at_pickup) then
    if old.arrived and new.arrived and not old.placed_at_pickup and new.placed_at_pickup
      and (old.spent_amount,old.postal_fee) is not distinct from (new.spent_amount,new.postal_fee)
      and public.is_admin() and exists(select from auth.users where id=auth.uid() and lower(email)='rahaf@she-store.com') then
      new.purchase_stage:='at_pickup';
      return new;
    end if;
    if (new.spent_amount,new.postal_fee) is distinct from (old.spent_amount,old.postal_fee)
      or exists(select from public.order_lifecycle_operations where order_id=old.id) then
      raise exception 'Use lifecycle RPC';
    end if;
    new.legacy_spent_amount:=coalesce(new.spent_amount,0);
    new.legacy_postal_fee:=coalesce(new.postal_fee,0);
    new.purchase_stage:=case when new.placed_at_pickup then 'at_pickup' when new.arrived then 'arrived'
      when old.arrived or old.placed_at_pickup then 'pending' else old.purchase_stage end;
  end if;
  return new;
end;
$guard$;
drop trigger if exists guard_lifecycle_costs on public.orders;
create trigger guard_lifecycle_costs before insert or update on public.orders
for each row execute function public.guard_lifecycle_costs();
drop trigger if exists guard_linked_postage on public.home_cash_transactions;
create trigger guard_linked_postage before insert on public.home_cash_transactions
for each row execute function public.guard_lifecycle_costs();
commit;
