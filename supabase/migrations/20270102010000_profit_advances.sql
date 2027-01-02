begin;
-- Allow advances without replacing any deployed authorization or cash checks.
do $advance$
declare
  body text := pg_get_functiondef('public.record_profit_payout(uuid,text,numeric,boolean,text)'::regprocedure);
  cap constant text := 'if p_amount>available then raise exception ''المبلغ أكبر من رصيد أرباح الطرف''; end if;';
begin
  if position(cap in body)=0 or position('if p_amount>cash_available' in body)=0 then
    raise exception 'Unexpected payout definition; review before enabling advances';
  end if;
  execute replace(body,cap,'');
end $advance$;
commit;
