-- Read only, after the finance events migration. Run as the database owner.
with targets as (
 select id,false instant,coalesce(paid_price,price) agreed,received_amount,remitted_amount,picked_up,collected from public.purchases
 union all select id,true,price,received_amount,remitted_amount,picked_up,collected from public.instant_pickups
), positions as (
 select t.*,s.paid,s.sent from targets t cross join lateral (
 select coalesce(sum(amount),0) paid,coalesce(sum(amount) filter(where remitted_at is not null),0) sent
 from public.purchase_payments where cancelled_at is null and
 (case when t.instant then instant_pickup_id else purchase_id end)=t.id) s
), profits as (
 select o.*,greatest(0,round(coalesce((select sum(coalesce(paid_price,price)) from public.purchases where order_id=o.id),0),2)
 -coalesce(o.spent_amount,0)-coalesce(o.postal_fee,0)-o.misc_deduction-o.marketing_fee) net
 from public.orders o
), shares as (
 select o.id,party,deduction,net,net*pct exact,priority from profits o cross join lateral (values
 ('home',home_profit_percent,home_profit_deduction,1),('rahaf',rahaf_profit_percent,rahaf_profit_deduction,2),
 ('mira',mira_profit_percent,mira_profit_deduction,3)) x(party,pct,deduction,priority)
), ranked as (
 select *,row_number() over(partition by id order by exact-floor(exact) desc,priority) pos,
 net*100-sum(floor(exact)) over(partition by id) remainder from shares
), compare as (
 select id,party,deduction,(floor(exact)+case when pos<=remainder then 1 else 0 end)/100-deduction expected,
 (to_jsonb(a)->>(party||'_profit'))::numeric recorded,(to_jsonb(a)->>(party||'_deduction'))::numeric saved_deduction
 from ranked join public.order_profit_accruals a on a.order_id=id
), payout as (
 select p.*,e.id is not null reversed,t.amount debit,r.amount credit
 from public.profit_payouts p left join public.finance_events e on e.kind='payout' and e.target_id=p.id
 left join public.home_cash_transactions t on t.id=p.cash_transaction_id
 left join public.home_cash_transactions r on r.reverses_id=t.id
), receipts as (
 select e.id,e.amount,e.cash_after-e.cash_before movement,sum((x->>'amount')::numeric) line_total
 from public.finance_events e cross join lateral jsonb_array_elements(e.details)x where e.kind='collection' group by e.id
), recognition as (
 select p.*,h.amount posted,c.amount compensated from public.purchase_payments p
 left join public.home_cash_transactions h on h.id=p.cash_transaction_id
 left join public.home_cash_transactions c on c.id=p.cancellation_cash_id
)
select jsonb_build_object(
 'as_of',now(),
 'ledger', (select jsonb_build_object('balance',sum(amount),'opening_entries',count(*) filter(where kind='tracking_started'),
 'receipts',sum(amount) filter(where kind in ('receipt','receipt_adjustment')),
 'expenses',sum(amount) filter(where kind in ('expense','expense_reversal')),
 'family_cash_net',coalesce(sum(amount) filter(where kind in ('family_loan','family_return','family_reverse')),0),
 'payouts',sum(amount) filter(where kind='profit_payout')) from public.home_cash_transactions),
 'application_balance_if_authorized',case when public.finance_rahaf() then public.get_home_cash_summary()->'balance' end,
 'recorded_entitlements',(select jsonb_agg(jsonb_build_object('party',party,'earned',earned,'paid',paid,'balance',balance,
 'expected_net_paid',(select coalesce(sum(amount),0) from payout p where p.party=b.party and not reversed))) from public.get_profit_balances() b),
 'retained_accruals',(select count(*) from public.order_profit_accruals a left join public.orders o on a.order_id=o.id where o.id is null),
 'unconfigured_or_unknown',(select count(*) from profits where home_profit_percent is null),
 'missing_accrual_review',(select count(*) from profits o where not exists(select from public.order_profit_accruals where order_id=o.id)),
 'estimate_differences_not_repairs',(select jsonb_agg(c) from compare c where expected is not null and (expected<>recorded or deduction is distinct from saved_deduction)),
 'payout_link_review',(select jsonb_agg(id) from payout where deduct_home_cash and (debit is distinct from -amount or (reversed and credit is distinct from amount))),
 'debt',(select sum(greatest(0,agreed-paid)) from positions),
 'pending_collection',(select sum(paid-sent) from positions),
 'purchase_review',(select jsonb_agg(id) from positions where (paid,sent) is distinct from (received_amount,remitted_amount)
 or paid>agreed or sent>paid or (collected and (not picked_up or sent<>paid or paid<>agreed))),
 'legacy_unknown',(select count(*) from recognition where legacy and cash_transaction_id is null),
 'excluded_receipts',(select count(*) from public.home_cash_receipts where excluded_before_start),
 'personal_noncash_review',(select jsonb_agg(id) from recognition where to_jsonb(recognition)->>'personal_method' in ('bank','profit')
   and (cash_transaction_id is not null or cash_recognized_amount<>0 or remitted_at is null)),
 'cash_link_review',(select jsonb_agg(id) from recognition where not legacy and coalesce(to_jsonb(recognition)->>'personal_method','cash')='cash' and
 ((remitted_at is not null and (posted is distinct from amount or cash_recognized_amount<>amount))
 or (cancelled_at is not null and cash_recognized_amount>0 and compensated is distinct from -cash_recognized_amount))),
 'duplicate_cash_links',(select count(*) from (select cash_transaction_id from recognition where cash_transaction_id is not null group by 1 having count(*)>1)d),
 'collection_review',(select jsonb_agg(id) from receipts where amount<>movement or amount<>line_total),
 'historical_costs_unknown_source',(select count(*) from profits where legacy_spent_amount>0 or legacy_postal_fee>0),
 'order_cost_review',(select jsonb_agg(o.id) from profits o left join public.home_cash_transactions h on h.id=o.postal_cash_transaction_id
 where (o.gift_card_amount is not null and o.spent_amount is distinct from o.gift_card_amount+o.additional_spending_amount)
 or (o.postal_fee_source='home' and o.postal_fee>0 and (h.amount is distinct from -o.postal_fee or h.order_id is distinct from o.id))
 or (o.postal_fee_source='card' and h.id is not null)),
 'stage_event_review',(select jsonb_agg(id) from profits o where exists(select from public.order_stage_cost_events where order_id=o.id)
 and (coalesce(o.spent_amount,0)-legacy_spent_amount<>coalesce((select sum(amount_delta) from public.order_stage_cost_events where order_id=o.id and stage='waiting'),0)
 or coalesce(o.postal_fee,0)-legacy_postal_fee<>coalesce((select sum(amount_delta) from public.order_stage_cost_events where order_id=o.id and stage='arrived'),0)))
) as reconciliation;
