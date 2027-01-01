begin;
alter table public.profit_payouts add column if not exists note text;

-- Delegate all validation, balance locking and ledger posting to the existing RPC.
create or replace function public.record_profit_payout_with_note(
  p_request_id uuid,p_party text,p_amount numeric,p_deduct_home_cash boolean,
  p_home_recipient text,p_note text
) returns public.profit_payouts language plpgsql security definer set search_path='' as $$
declare saved public.profit_payouts; previous boolean;
  memo text:=nullif(btrim(p_note),'');
begin
  if not coalesce(public.is_admin(),false) then raise insufficient_privilege; end if;
  perform 1 from public.home_cash_account where id=1 for update;
  select exists(select from public.profit_payouts where id=p_request_id) into previous;
  saved:=public.record_profit_payout(p_request_id,p_party,p_amount,p_deduct_home_cash,p_home_recipient);
  if previous then
    if saved.note is distinct from memo then raise exception 'Payout note differs from original request'; end if;
  elsif memo is not null then
    update public.profit_payouts set note=memo where id=saved.id returning * into strict saved;
  end if;
  return saved;
end;
$$;
revoke all on function public.record_profit_payout_with_note(uuid,text,numeric,boolean,text,text) from public,anon,authenticated;
grant execute on function public.record_profit_payout_with_note(uuid,text,numeric,boolean,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
