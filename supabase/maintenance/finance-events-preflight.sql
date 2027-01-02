-- Before finance_events only. No RPC execution or customer data.
select signature, pg_get_function_arguments(oid) as arguments,
 pg_get_function_result(oid) as result,
 case when signature like 'payment_target%' then pg_get_functiondef(oid) end as target_definition,
 case when signature like 'payment_target%' then (
   select jsonb_object_agg(rel,missing) from (
     select rel,array(select k from unnest(array['picked_up','received_amount','price','collected','customer_name','pickup_point','picked_up_at']
       || case when rel='purchases' then array['paid_price','order_id'] else '{}'::text[] end) k
       where not exists(select from pg_attribute where attrelid=to_regclass('public.'||rel) and attname=k and not attisdropped)) missing
     from unnest(array['purchases','instant_pickups']) rel
   ) fields
 ) end as missing_fields
from unnest(array['refresh_purchase_payment_totals(uuid,boolean,boolean)',
 'collect_purchase_payments(uuid[],boolean)','cancel_purchase_payment(uuid,text)',
 'payment_target(uuid,boolean)']) signature
cross join lateral (select to_regprocedure('public.'||signature)::oid as oid) lookup;
