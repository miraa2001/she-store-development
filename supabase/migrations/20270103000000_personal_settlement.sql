begin;
-- NULL household = pre-cutover order. Defaults apply only to future inserts.
alter table public.orders add column household jsonb, add column personal_totals jsonb not null default '{}';
alter table public.orders alter column household set default '{}';
alter table public.order_profit_accruals add column household_accounts jsonb;
alter table public.profit_payouts add column individual_period boolean;
alter table public.profit_payouts alter column individual_period set default true;
alter table public.purchases add column personal_owner text check(personal_owner in ('mira','rahaf','reem','rawand','mama'));
alter table public.purchase_payments add column personal_method text check(personal_method in ('cash','bank','profit'));
create table public.personal_settlements(
 id uuid primary key, purchase_id uuid unique not null references public.purchases(id),
 order_id uuid not null references public.orders(id), beneficiary text not null,
 profit numeric(14,2) not null, cash numeric(14,2) not null, bank numeric(14,2) not null,
 created_by uuid not null, created_at timestamptz not null default clock_timestamp()
);
alter table public.personal_settlements enable row level security;
revoke all on public.personal_settlements from public,anon,authenticated;
grant select on public.personal_settlements to authenticated;
create policy personal_read on public.personal_settlements for select to authenticated using(public.finance_rahaf());

create function public.check_household() returns trigger language plpgsql security definer set search_path='' as $$
declare k text; pct numeric:=0; ded numeric:=0; auto jsonb;
begin
 if tg_op='INSERT' then new.household:='{}'; new.personal_totals:='{}';
 elsif (old.household is null)<>(new.household is null) then raise exception 'التوزيع السابق محفوظ'; end if;
 if new.household is null then return new; end if;
 if tg_op='UPDATE' and (new.household,new.personal_totals) is distinct from (old.household,old.personal_totals)
 and not public.finance_rahaf() then raise insufficient_privilege; end if;
 select coalesce(jsonb_object_agg(beneficiary,total),'{}') into auto from
 (select beneficiary,sum(profit) total from public.personal_settlements where order_id=new.id and profit>0 group by beneficiary) s;
 if new.personal_totals<>auto then raise exception 'تغيّرت المخصومات، حدّثي الطلبية'; end if;
 foreach k in array array['reem','rawand','mama'] loop
   if new.home_profit_percent is not null and (
      coalesce(new.household->k->>'pct','') !~ '^[0-9]{1,3}([.][0-9]{1,2})?$' or
      coalesce(new.household->k->>'manual','') !~ '^[0-9]+([.][0-9]{1,2})?$') then raise exception 'أدخلي توزيع البيت'; end if;
   pct:=pct+coalesce((new.household->k->>'pct')::numeric,0);
   ded:=ded+coalesce((new.household->k->>'manual')::numeric,0)+coalesce((auto->>k)::numeric,0);
 end loop;
 if pct<>coalesce(new.home_profit_percent,0) or ded<>new.home_profit_deduction
 or new.mira_profit_deduction<coalesce((auto->>'mira')::numeric,0)
 or new.rahaf_profit_deduction<coalesce((auto->>'rahaf')::numeric,0) then raise exception 'راجعي مجموع نسب ومخصومات البيت'; end if;
 return new;
end $$;
create trigger check_household before insert or update of household,personal_totals,home_profit_percent,home_profit_deduction,mira_profit_deduction,rahaf_profit_deduction on public.orders for each row execute function public.check_household();

-- Apportion the parent's recorded gross cents, not a second estimate of order profit.
create function public.snapshot_household() returns trigger language plpgsql security definer set search_path='' as $$
declare h jsonb; a jsonb; gross numeric:=(new.home_profit+new.home_deduction)*100;
begin
 select household,personal_totals into h,a from public.orders where id=new.order_id;
 if h is null then return new; end if;
 with parts as (
 select k,i,coalesce((h->k->>'pct')::numeric,0) pct,
 coalesce((h->k->>'manual')::numeric,0)+coalesce((a->>k)::numeric,0) d
 from unnest(array['reem','rawand','mama']) with ordinality u(k,i)
 ), amounts as (
 select *,coalesce(gross*pct/nullif(sum(pct) over(),0),0) v from parts
 ), ranked as (
 select *,row_number() over(order by v-floor(v) desc,i) pos,gross-sum(floor(v)) over() rest from amounts
 )
 select jsonb_object_agg(k,jsonb_build_object('profit',(floor(v)+case when pos<=rest then 1 else 0 end)/100-d,'deduction',d,'pct',pct))
 into new.household_accounts from ranked;
 if (select sum((value->>'profit')::numeric) from jsonb_each(new.household_accounts))<>new.home_profit then raise exception 'Household mismatch'; end if;
 return new;
end $$;
create trigger snapshot_household before insert or update on public.order_profit_accruals for each row execute function public.snapshot_household();

create function public.protect_personal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='finance_events' then
   if new.kind='payout' and exists(select from public.profit_payouts where id=new.target_id and individual_period is not true)
   then raise exception 'التسليمات السابقة للعرض فقط'; end if;
 elsif tg_table_name='purchase_payments' then
   if new.purchase_id is not null and exists(select from public.purchases where id=new.purchase_id and personal_owner is not null) then
     if new.personal_method is null or not public.finance_rahaf() or not exists(select from public.personal_settlements where purchase_id=new.purchase_id)
     or new.cancelled_at is not null then raise exception 'الدفعة جزء من تسوية شخصية'; end if;
   end if;
 else
   if tg_op='UPDATE' and old.personal_owner is distinct from new.personal_owner and
     (not public.finance_rahaf() or old.picked_up or old.collected or exists(select from public.purchase_payments where purchase_id=new.id))
     then raise exception 'لا يمكن تحويل مشترى مرتبط بدفعات'; end if;
   if new.personal_owner is not null then
     if not public.finance_rahaf() or new.pickup_point is distinct from 'من البيت' or new.customer_id is not null or
     new.customer_name is distinct from (case new.personal_owner when 'reem' then 'ريم' when 'rawand' then 'روند' when 'mama' then 'ماما' when 'rahaf' then 'رهف' else 'ميرا' end)
     then raise exception 'المشترى الشخصي من البيت فقط'; end if;
     if new.picked_up and not exists(select from public.personal_settlements s where s.purchase_id=new.id and s.order_id=new.order_id
       and s.profit+s.cash+s.bank=coalesce(new.paid_price,new.price)) then raise exception 'التسوية الكاملة مطلوبة'; end if;
   end if;
 end if;
 return new;
end $$;
create trigger protect_personal before insert or update on public.purchases for each row execute function public.protect_personal();
create trigger protect_personal_payment before insert or update on public.purchase_payments for each row execute function public.protect_personal();
create trigger protect_prior_payout before insert on public.finance_events for each row execute function public.protect_personal();

create function public.settle_personal(p_request uuid,p_purchase uuid,p_owner text,p_profit numeric,p_bank numeric,p_cash numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.purchases; o public.orders; prior public.personal_settlements; k text; v numeric; bucket text;
begin
 if not public.finance_rahaf() then raise insufficient_privilege; end if;
 select * into strict o from public.orders where id=(select order_id from public.purchases where id=p_purchase) for update;
 perform 1 from public.home_cash_account where id=1 for update;
 if not found then raise exception 'مصاري البيت غير متاحة'; end if;
 select * into strict p from public.purchases where id=p_purchase and order_id=o.id for update;
 select * into prior from public.personal_settlements where id=p_request;
 if found then
   if (prior.purchase_id,prior.beneficiary,prior.profit,prior.bank,prior.cash) is distinct from (p_purchase,p_owner,p_profit,p_bank,p_cash)
   then raise exception 'تغيّرت التسوية'; end if;
   return to_jsonb(p);
 end if;
 if p.personal_owner is null or p.personal_owner is distinct from p_owner or p.picked_up or p.collected or p.ready_for_pickup is not true
 or p.received_amount<>0 or exists(select from public.purchase_payments where purchase_id=p.id)
 then raise exception 'راجعي حالة المشترى'; end if;
 if exists(select from unnest(array[p_profit,p_cash,p_bank]) x where x is null or x<0 or x<>round(x,2) or x::text in ('NaN','Infinity'))
 or p_profit+p_bank+p_cash is distinct from coalesce(p.paid_price,p.price) then raise exception 'لازم تسددي المبلغ كامل'; end if;
 if p_profit>0 and (o.household is null or o.home_profit_percent is null) then raise exception 'خصم الأرباح يتطلب طلبية جديدة بنسب محددة'; end if;
 insert into public.personal_settlements(id,purchase_id,order_id,beneficiary,profit,cash,bank,created_by)
 values(p_request,p.id,o.id,p_owner,p_profit,p_cash,p_bank,auth.uid());
 if p_profit>0 then
   update public.orders set personal_totals=jsonb_set(personal_totals,array[p_owner],to_jsonb(coalesce((personal_totals->>p_owner)::numeric,0)+p_profit)),
   home_profit_deduction=home_profit_deduction+case when p_owner in ('reem','rawand','mama') then p_profit else 0 end,
   mira_profit_deduction=mira_profit_deduction+case when p_owner='mira' then p_profit else 0 end,
   rahaf_profit_deduction=rahaf_profit_deduction+case when p_owner='rahaf' then p_profit else 0 end where id=o.id;
 end if;
 for k,v in select * from (values('cash',p_cash),('bank',p_bank),('profit',p_profit)) methods loop
   if v>0 then
     insert into public.purchase_payments(purchase_id,amount,pickup_point,personal_method,received_on_pickup,created_by,remitted_at,remitted_by)
     values(p.id,v,p.pickup_point,k,true,auth.uid(),case when k<>'cash' then clock_timestamp() end,case when k<>'cash' then auth.uid() end);
   end if;
 end loop;
 return public.refresh_purchase_payment_totals(p.id,false,true);
end $$;
revoke all on function public.settle_personal(uuid,uuid,text,numeric,numeric,numeric) from public,anon;
grant execute on function public.settle_personal(uuid,uuid,text,numeric,numeric,numeric) to authenticated;
create function public.household_balances()
returns table(party text,earned numeric,paid numeric,balance numeric)
language sql stable security definer set search_path='' as $$
 with totals as (
 select k,coalesce((select sum((a.household_accounts->k->>'profit')::numeric)
   from public.order_profit_accruals a),0) earned,
 coalesce((select sum(t.amount) from public.profit_payouts t where t.individual_period and t.party='home'
   and t.home_recipient=k and not exists(select from public.finance_events e where e.kind='payout' and e.target_id=t.id)),0) paid
 from unnest(array['reem','rawand','mama']) k where public.finance_rahaf())
 select k,earned,paid,earned-paid from totals
$$;
revoke all on function public.household_balances() from public,anon;
grant execute on function public.household_balances() to authenticated;
notify pgrst,'reload schema';
commit;
