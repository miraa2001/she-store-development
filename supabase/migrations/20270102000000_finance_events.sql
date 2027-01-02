begin;
create function public.finance_rahaf() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.is_admin(),false) and exists(select from auth.users where id=auth.uid() and lower(email)='rahaf@she-store.com')
$$;
revoke all on function public.finance_rahaf() from public,anon;
grant execute on function public.finance_rahaf() to authenticated;

create table public.finance_events(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('collection','activation','payout','expense','collection_reverse','correction','order_reverse','payment_cancel')),
 target_id uuid, actor uuid not null, actor_email text not null, created_at timestamptz not null default clock_timestamp(),
 amount numeric not null, cash_before numeric not null,cash_after numeric not null,reason text,
 details jsonb not null default '[]',unique(kind,target_id)
);
create unique index finance_activation_once on public.finance_events(kind) where kind='activation';
alter table public.finance_events enable row level security;
revoke all on public.finance_events from public,anon,authenticated;
grant select on public.finance_events to authenticated;
create policy finance_owner on public.finance_events for select to authenticated using(public.finance_rahaf());

-- Independent of the deployed point-specific checks, reject any staff installment.
create function public.only_full_staff_receipts() returns trigger language plpgsql security definer set search_path='' as $$
declare t jsonb;
begin
 if public.finance_rahaf() then return new; end if;
 t:=public.payment_target(coalesce(new.purchase_id,new.instant_pickup_id),new.instant_pickup_id is not null);
 if new.received_on_pickup is not true or (t->>'picked_up')::boolean or (t->>'received_amount')::numeric<>0
    or new.amount is distinct from coalesce(t->>'paid_price',t->>'price')::numeric then
   raise exception 'الدفعات الجزئية متاحة لرهف فقط' using errcode='42501';
 end if;
 return new;
end $$;
create trigger only_full_staff_receipts before insert on public.purchase_payments for each row execute function public.only_full_staff_receipts();

alter function public.collect_purchase_payments(uuid[],boolean) rename to collect_payments_internal;
revoke all on function public.collect_payments_internal(uuid[],boolean) from public,anon,authenticated;
-- Include no-op requests: a delayed retry must not take a later installment.
create table public.collection_requests(
 request_id uuid primary key, actor uuid not null, purchases uuid[] not null,
 instant boolean not null, total numeric not null, receipt uuid references public.finance_events(id)
);
alter table public.collection_requests enable row level security;
revoke all on public.collection_requests from public,anon,authenticated;
create function public.collect_purchase_payments(p_ids uuid[],p_instant boolean,p_request_id uuid) returns numeric
language plpgsql security definer set search_path='' as $$
declare initial numeric; total numeric; lines jsonb; ids uuid[]; email text; item uuid; t jsonb; zeros jsonb:='[]';
 prior public.collection_requests; batch uuid;
begin
 if not public.finance_rahaf() then raise insufficient_privilege; end if;
 perform 1 from public.home_cash_account where id=1 for update;
 if not found then raise exception 'Cash account unavailable'; end if;
 p_ids:=array(select distinct unnest(p_ids) order by 1);
 if p_request_id is null or cardinality(p_ids)=0 or array_position(p_ids,null) is not null or p_instant is null then
   raise exception 'Invalid collection request';
 end if;
 select * into prior from public.collection_requests where request_id=p_request_id;
 if found then
   if prior.actor<>auth.uid() or prior.purchases<>p_ids or prior.instant<>p_instant then raise exception 'Collection request changed'; end if;
   return prior.total;
 end if;
 select coalesce(sum(amount),0) into initial from public.home_cash_transactions;
 select u.email into email from auth.users u where id=auth.uid();
 for item in select distinct unnest(p_ids) order by 1 loop
   t:=public.payment_target(item,p_instant);
   if not coalesce((t->>'picked_up')::boolean,false) then raise exception 'لم يتم الاستلام'; end if;
   if not (t->>'collected')::boolean and coalesce(t->>'paid_price',t->>'price')::numeric=0 then
     zeros:=zeros||jsonb_build_array(jsonb_build_object('purchase',item,'customer',t->>'customer_name','location',t->>'pickup_point',
       'order_name',(select order_name from public.orders where id=(t->>'order_id')::uuid),'instant',p_instant,'pickup',t->>'picked_up_at','amount',0));
   end if;
 end loop;
 select array_agg(id) into ids from public.purchase_payments where cancelled_at is null and remitted_at is null
 and (case when p_instant then instant_pickup_id else purchase_id end)=any(p_ids);
 total:=public.collect_payments_internal(p_ids,p_instant);
 select coalesce(jsonb_agg(jsonb_build_object('payment',p.id,'purchase',coalesce(p.purchase_id,p.instant_pickup_id),
 'customer',coalesce(b.customer_name,i.customer_name),'order_name',o.order_name,'instant',p_instant,
 'pickup',coalesce(b.picked_up_at,i.picked_up_at),'location',p.pickup_point,'amount',p.amount,'paid_at',p.created_at,
 'paid_by',p.created_by,'cash',p.cash_transaction_id,'remitted_at',p.remitted_at) order by p.id),'[]') into lines
 from public.purchase_payments p left join public.purchases b on b.id=p.purchase_id left join public.orders o on o.id=b.order_id
 left join public.instant_pickups i on i.id=p.instant_pickup_id where p.id=any(ids) and p.remitted_at is not null;
 if total is distinct from (select coalesce(sum((x->>'amount')::numeric),0) from jsonb_array_elements(lines) x)
 or initial+total<>(select coalesce(sum(amount),0) from public.home_cash_transactions) then raise exception 'Collection mismatch'; end if;
 if lines||zeros<>'[]'::jsonb then
   insert into public.finance_events(kind,actor,actor_email,amount,cash_before,cash_after,details)
   values('collection',auth.uid(),email,total,initial,initial+total,lines||zeros) returning id into batch;
 end if;
 insert into public.collection_requests values(p_request_id,auth.uid(),p_ids,p_instant,total,batch);
 return total;
end $$;
revoke all on function public.collect_purchase_payments(uuid[],boolean,uuid) from public,anon;
grant execute on function public.collect_purchase_payments(uuid[],boolean,uuid) to authenticated;

-- Preserve the installed accrual logic and subtract only explicitly reversed payouts.
do $patch$
declare def text:=pg_get_functiondef('public.get_profit_balances()'::regprocedure);
 pattern constant text:='\mleft\s+join\s+public\.profit_payouts\s+t\s+on\s+t\.party\s*=\s*p\.party\M';
begin
 if regexp_count(def,pattern,1,'i')<>1 then raise exception 'Review live profit function before proceeding'; end if;
 execute regexp_replace(def,pattern,
 '\& and not exists(select from public.finance_events e where e.kind=''payout'' and e.target_id=t.id)','i');
end $patch$;

revoke execute on function public.cancel_home_cash_expense(uuid) from public,anon,authenticated;
create function public.finance_action(p_kind text,p_id uuid,p_reason text,p_expected numeric,p_new numeric default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare initial numeric; delta numeric:=0; email text; payout public.profit_payouts; receipt public.finance_events; line jsonb;
 tx public.home_cash_transactions; result uuid; memo text:=nullif(btrim(p_reason),''); replacement uuid;
begin
 if not public.finance_rahaf() then raise insufficient_privilege; end if;
 perform 1 from public.home_cash_account where id=1 for update;
 if not found then raise exception 'Cash account unavailable'; end if;
 select coalesce(sum(amount),0) into initial from public.home_cash_transactions;
 select u.email into email from auth.users u where id=auth.uid();
 if p_kind='activation' and p_id is null then
   insert into public.finance_events(kind,actor,actor_email,amount,cash_before,cash_after)
   values('activation',auth.uid(),email,0,initial,initial) returning id into result;
   return result;
 end if;
 if p_id is null or (p_kind<>'correction' and memo is null) then raise exception 'سبب التراجع مطلوب'; end if;
 if p_kind='collection_reverse' then
   select * into strict receipt from public.finance_events where kind='collection' and id=p_id;
   for line in select value from jsonb_array_elements(receipt.details) loop
     if line->>'payment' is null then raise exception 'Zero-value handover requires separate review'; end if;
     update public.purchase_payments set remitted_at=null,remitted_by=null,cash_recognized_amount=0,cash_transaction_id=null
     where id=(line->>'payment')::uuid and cash_transaction_id=(line->>'cash')::uuid and cancelled_at is null
       and remitted_at is not null and amount=(line->>'amount')::numeric and cash_recognized_amount=amount;
     if not found then raise exception 'تم تعديل دفعة مرتبطة بهذا التحصيل'; end if;
     insert into public.home_cash_transactions(kind,amount,source,purchase_id,instant_pickup_id,order_name,customer_name,note,reverses_id,created_by,actor_email)
       select 'receipt_adjustment',-amount,source,purchase_id,instant_pickup_id,order_name,customer_name,memo,id,auth.uid(),email
       from public.home_cash_transactions where id=(line->>'cash')::uuid and amount=(line->>'amount')::numeric;
     if not found then raise exception 'Missing cash effect'; end if;
     perform public.refresh_purchase_payment_totals((line->>'purchase')::uuid,(line->>'instant')::boolean,false);
   end loop;
   delta:=-receipt.amount;
 elsif p_kind='payout' then
   select * into strict payout from public.profit_payouts where id=p_id;
   if payout.deduct_home_cash then
     delta:=payout.amount;
     insert into public.home_cash_transactions(kind,amount,source,customer_name,note,reverses_id,created_by,actor_email)
       select 'profit_payout',delta,source,customer_name,memo,id,auth.uid(),email from public.home_cash_transactions
       where id=payout.cash_transaction_id and kind='profit_payout' and amount=-delta;
     if not found then raise exception 'Missing payout cash effect'; end if;
   end if;
 elsif p_kind in ('expense','correction') then
   select * into strict tx from public.home_cash_transactions where id=p_id and kind='expense' and order_id is null;
   delta:=-tx.amount;
   if p_kind='correction' then
     if p_new is null or p_new<=0 or p_new<>round(p_new,2) or p_new::text in ('NaN','Infinity') or p_new=delta then raise exception 'Invalid correction'; end if;
     delta:=delta-p_new;
     if delta<0 and initial+delta<0 then raise exception 'الرصيد غير كاف'; end if;
     memo:='تصحيح مبلغ المصروف';
   end if;
   insert into public.home_cash_transactions(kind,amount,category,quantity,note,reverses_id,created_by,actor_email)
   values('expense_reversal',-tx.amount,tx.category,tx.quantity,memo,p_id,auth.uid(),email);
   if p_kind='correction' then
     insert into public.home_cash_transactions(kind,amount,category,quantity,note,created_by,actor_email)
     values('expense',-p_new,tx.category,tx.quantity,tx.note,auth.uid(),email) returning id into replacement;
   end if;
 else raise exception 'Unknown operation'; end if;
 if delta is distinct from p_expected or initial+delta<>(select sum(amount) from public.home_cash_transactions) then raise exception 'Financial impact changed'; end if;
 insert into public.finance_events(kind,target_id,actor,actor_email,amount,cash_before,cash_after,reason,details)
 values(p_kind,p_id,auth.uid(),email,delta,initial,initial+delta,memo,jsonb_build_object('replacement',replacement,'entitlement',payout.amount,'party',payout.party))
 returning id into result;
 return result;
end $$;
revoke all on function public.finance_action(text,uuid,text,numeric,numeric) from public,anon;
grant execute on function public.finance_action(text,uuid,text,numeric,numeric) to authenticated;
-- A reversal is never a legacy amount edit. Keep the existing RPC for ordinary saves.
alter table public.order_lifecycle_operations add column reversal_reason text;
alter function public.transition_order_lifecycle(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric)
 rename to lifecycle_internal;
revoke execute on function public.lifecycle_internal(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric) from public,anon,authenticated;
create function public.transition_order_lifecycle(p_order_id uuid,p_request_id uuid,p_next_stage text,
 p_gift_card numeric default null,p_additional_spending numeric default null,p_postal_fee numeric default null,
 p_postal_source text default null,p_reverse_costs boolean default false,p_confirm_source_change boolean default false,
 p_edit_costs boolean default false,p_misc_deduction numeric default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; memo text:=nullif(btrim(p_reason),''); prior numeric; final_cash numeric;
begin
 if not public.finance_rahaf() then raise insufficient_privilege; end if;
 if (p_reverse_costs or p_confirm_source_change) and memo is null then raise exception 'سبب التراجع مطلوب'; end if;
 if p_reverse_costs or p_confirm_source_change then
   perform 1 from public.orders where id=p_order_id for update;
   perform 1 from public.home_cash_account where id=1 for update;
   select coalesce(sum(amount),0) into prior from public.home_cash_transactions;
 end if;
 result:=public.lifecycle_internal(p_order_id,p_request_id,p_next_stage,p_gift_card,p_additional_spending,p_postal_fee,
   p_postal_source,p_reverse_costs,p_confirm_source_change,p_edit_costs,p_misc_deduction);
 if p_reverse_costs or p_confirm_source_change then
   update public.order_lifecycle_operations set reversal_reason=memo where request_id=p_request_id and reversal_reason is null;
   if exists(select from public.order_lifecycle_operations where request_id=p_request_id and reversal_reason is distinct from memo)
     then raise exception 'Reversal reason changed'; end if;
   select coalesce(sum(amount),0) into final_cash from public.home_cash_transactions;
   insert into public.finance_events(kind,target_id,actor,actor_email,amount,cash_before,cash_after,reason,details)
   select 'order_reverse',p_request_id,id,email,final_cash-prior,prior,final_cash,memo,jsonb_build_object('order_id',p_order_id)
   from auth.users where id=auth.uid() on conflict(kind,target_id) do nothing;
 end if;
 return result;
end $$;
revoke execute on function public.transition_order_lifecycle(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric,text) from public,anon;
grant execute on function public.transition_order_lifecycle(uuid,uuid,text,numeric,numeric,numeric,text,boolean,boolean,boolean,numeric,text) to authenticated;

alter function public.cancel_purchase_payment(uuid,text) rename to cancel_payment_internal;
revoke execute on function public.cancel_payment_internal(uuid,text) from public,anon,authenticated;
create function public.cancel_purchase_payment(p_payment_id uuid,p_reason text,p_expected numeric default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare entry public.purchase_payments; result jsonb; prior numeric; final_cash numeric;
begin
 if not public.finance_rahaf() then raise insufficient_privilege; end if;
 perform 1 from public.home_cash_account where id=1 for update;
 select * into strict entry from public.purchase_payments where id=p_payment_id for update;
 if entry.cancelled_at is not null or entry.cash_recognized_amount is distinct from p_expected then raise exception 'تغيّرت حالة الدفعة، أعيدي تحميلها'; end if;
 select coalesce(sum(amount),0) into prior from public.home_cash_transactions;
 result:=public.cancel_payment_internal(p_payment_id,p_reason);
 select coalesce(sum(amount),0) into final_cash from public.home_cash_transactions;
 insert into public.finance_events(kind,target_id,actor,actor_email,amount,cash_before,cash_after,reason,details)
 select 'payment_cancel',p_payment_id,id,email,final_cash-prior,prior,final_cash,p_reason,to_jsonb(entry)
 from auth.users where id=auth.uid();
 return result;
end $$;
revoke execute on function public.cancel_purchase_payment(uuid,text,numeric) from public,anon;
grant execute on function public.cancel_purchase_payment(uuid,text,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
