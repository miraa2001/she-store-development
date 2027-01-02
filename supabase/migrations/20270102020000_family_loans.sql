begin;
alter table public.home_cash_transactions
 add column family_loan_id uuid references public.home_cash_transactions(id),
 drop constraint home_cash_transactions_kind_check,
 add constraint home_cash_transactions_kind_check check(kind in
 ('tracking_started','receipt','receipt_adjustment','expense','expense_reversal','profit_payout',
 'family_loan','family_return','family_reverse')),
 add constraint family_cash_shape check (
   (family_loan_id is not null) = (kind in ('family_loan','family_return','family_reverse'))
   and (kind <> 'family_loan' or (family_loan_id=id and amount<0))
   and (kind <> 'family_return' or amount>0)
   and (kind <> 'family_reverse' or reverses_id is not null));
create index family_cash_entries on public.home_cash_transactions(family_loan_id) where family_loan_id is not null;

create function public.family_cash(p_request uuid,p_kind text,p_target uuid,p_name text,p_amount numeric,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 prior public.home_cash_transactions;
 target public.home_cash_transactions;
 borrower text:=nullif(btrim(p_name),'');
 memo text:=nullif(btrim(p_note),'');
 loan uuid;
 delta numeric;
 owed numeric;
begin
 if public.finance_rahaf() is not true then raise insufficient_privilege; end if;
 perform 1 from public.home_cash_account where id=1 for update;
 if not found or p_request is null or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2)
    or p_amount::text in ('NaN','Infinity') then raise exception 'أدخلي مبلغاً صالحاً'; end if;
 if p_kind='family_loan' then
   if borrower is null or p_target is not null then raise exception 'أدخلي اسم المستلف'; end if;
   loan:=p_request;
   delta:=-p_amount;
 else
   select * into strict target from public.home_cash_transactions where id=p_target and kind in ('family_loan','family_return');
   borrower:=target.customer_name;
   loan:=target.family_loan_id;
   if p_kind='family_return' and target.kind='family_loan' then
     delta:=p_amount;
   elsif p_kind='family_reverse' and memo is not null and p_amount=abs(target.amount) then
     delta:=-target.amount;
   else raise exception 'راجعي المبلغ وسبب التراجع'; end if;
 end if;
 select * into prior from public.home_cash_transactions where id=p_request;
 if found then
   if (prior.kind,prior.family_loan_id,prior.amount,prior.customer_name,prior.note,prior.reverses_id)
     is distinct from (p_kind,loan,delta,borrower,memo,case when p_kind='family_reverse' then p_target end)
     then raise exception 'تغيّرت بيانات العملية'; end if;
   return prior.id;
 end if;
 select -coalesce(sum(amount),0) into owed from public.home_cash_transactions where family_loan_id=loan;
 if p_kind='family_loan' and p_amount>(select coalesce(sum(amount),0) from public.home_cash_transactions)
    then raise exception 'الرصيد غير كاف'; end if;
 if p_kind='family_return' and delta>owed then raise exception 'المبلغ أكبر من الدين المتبقي'; end if;
 if p_kind='family_reverse' and (exists(select from public.home_cash_transactions where reverses_id=p_target)
   or (target.kind='family_loan' and owed<>delta)) then raise exception 'راجعي الحركات المرتبطة أولاً'; end if;
 insert into public.home_cash_transactions(id,kind,family_loan_id,amount,customer_name,note,reverses_id,created_by,actor_email)
 values(p_request,p_kind,loan,delta,borrower,memo,case when p_kind='family_reverse' then p_target end,
 auth.uid(),(select email from auth.users where id=auth.uid()));
 return p_request;
end $$;
revoke all on function public.family_cash(uuid,text,uuid,text,numeric,text) from public,anon;
grant execute on function public.family_cash(uuid,text,uuid,text,numeric,text) to authenticated;
notify pgrst,'reload schema';
commit;
