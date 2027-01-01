import assert from "node:assert/strict";
import test from "node:test";
import { paymentDatabase, id, sqlFile } from "./helpers/payment-database.mjs";

const migrationName = "20270101000000_order_lifecycle_costs.sql";

test("order lifecycle costs are atomic, idempotent, auditable and preserve legacy totals", async t => {
  const { db, identity } = await paymentDatabase();
  t.after(() => db.close());
  await db.exec(`insert into public.orders(id,order_name,spent_amount,postal_fee,arrived,placed_at_pickup)
    values('${id(300)}','Legacy costs',20,5,false,false)`);
  await db.exec("alter table public.orders add column placed_at_pickup_at timestamptz");
  const readiness=await sqlFile("20261106000000_location_readiness_and_pickup_actor.sql");
  await db.exec(readiness.slice(readiness.indexOf("create or replace function public.apply_location_pickup_readiness()"),
    readiness.indexOf("execute function public.sync_location_pickup_readiness();")+"execute function public.sync_location_pickup_readiness();".length));
  await db.exec(`
    alter table orders add column if not exists misc_deduction numeric default 0;
    create table hits(name text);
    create function count_hit() returns trigger language plpgsql as $$
    begin insert into public.hits values(tg_name); return new; end $$;
    create trigger "order-hook" after update on orders for each row execute function count_hit();
    create trigger readiness_hit after update of arrived,placed_at_pickup on orders for each row execute function count_hit();
    create trigger profit_hit after update of spent_amount,postal_fee,misc_deduction on orders for each row execute function count_hit();
  `);
  await db.exec(`insert into orders(id,order_name,spent_amount,postal_fee,arrived,placed_at_pickup)
    values('${id(302)}','Historical zero postage',20,0,true,false)`);
  const migration=await sqlFile(migrationName);
  const mode=async()=> (await db.query("select tgenabled from pg_trigger where tgname='order-hook'")).rows[0].tgenabled;
  const balances=async()=> (await db.query(`select (select sum(amount) from home_cash_transactions) cash,
    (select jsonb_agg(a order by order_id) from order_profit_accruals a) profits,
    (select jsonb_agg(jsonb_build_array(spent_amount,postal_fee) order by id) from orders) costs`)).rows;
  const before=await balances();
  for(const [setting,expected] of [["enable always","A"],["enable replica","R"],["disable","D"],["enable","O"]]){
    await db.exec(`alter table orders ${setting} trigger "order-hook"`);
    await assert.rejects(db.exec(migration.replace("  if mode_before='O'", "  raise exception 'forced failure'; if mode_before='O'")),/forced failure/);
    await db.exec("rollback");
    assert.equal(await mode(),expected);
    assert.deepEqual(await balances(),before);
    await db.exec(migration.replace("commit;", ""));
    assert.equal(await mode(),expected);
    assert.deepEqual(await balances(),before);
    assert.deepEqual((await db.query("select * from hits")).rows,[]);
    await db.exec("rollback");
  }
  await db.exec(migration);
  await db.exec(migration);
  let target=300;
  const call = (request, stage, gift=null, additional=null, postal=null, source=null, reverse=false, sourceChange=false, edit=false, misc=null) =>
    db.query("select public.transition_order_lifecycle($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as result",
      [id(target),id(request),stage,gift,additional,postal,source,reverse,sourceChange,edit,misc]);

  assert.equal(Number((await db.query("select spent_amount from public.orders where id=$1",[id(target)])).rows[0].spent_amount),20);
  assert.equal(Number((await db.query("select legacy_spent_amount from public.orders where id=$1",[id(target)])).rows[0].legacy_spent_amount),20);
  assert.equal((await db.query("select purchase_stage from orders where id=$1",[id(target)])).rows[0].purchase_stage,"pending");
  await assert.rejects(db.exec(`update orders set spent_amount=21,postal_fee=7 where id='${id(300)}'`),/lifecycle RPC/);
  await assert.rejects(call(790,"waiting",21,0),/Historical/);
  await call(791,"waiting");
  await call(792,"arrived");
  await assert.rejects(call(793,"arrived",null,null,7,"home"),/Historical/);
  assert.deepEqual((await db.query("select spent_amount::int,postal_fee::int from orders where id=$1",[id(target)])).rows[0],{spent_amount:20,postal_fee:5});
  for (target of [300,302]) {
  await db.exec("begin");
  await db.exec(`insert into purchases(id,order_id,customer_name,price,pickup_point,picked_up,collected) values
    ('${id(991)}','${id(target)}','Home',10,'من البيت',false,false),
    ('${id(992)}','${id(target)}','Point',10,'من نقطة الاستلام',false,false)`);
  await db.query("select record_purchase_payment($1,$2,10,true,false)",[id(993),id(991)]);
  await db.query("select collect_purchase_payments($1,false)",[[id(991)]]);
  const snapshot=await balances();
  const financialHistory=async()=> (await db.query(`select postal_fee,legacy_postal_fee,postal_fee_source,postal_cash_transaction_id,
    (select jsonb_agg(t order by id) from home_cash_transactions t) ledger,
    (select count(*) from order_stage_cost_events) events from orders where id=$1`,[id(target)])).rows;
  const history=await financialHistory();
  await call(794,"at_pickup");
  assert.deepEqual(await financialHistory(),history);
  assert.equal((await db.query("select purchase_stage from orders where id=$1",[id(target)])).rows[0].purchase_stage,"at_pickup");
  assert.deepEqual(await balances(),snapshot);
  assert.deepEqual((await db.query("select collected,ready_for_pickup from purchases where order_id=$1 order by id",[id(target)])).rows,
    [{collected:true,ready_for_pickup:true},{collected:false,ready_for_pickup:true}]);
  await assert.rejects(call(795,"preparing",null,null,null,null,true));
  await db.exec("rollback");
  }
  await assert.rejects(db.exec(`delete from orders where id='${id(300)}'`),/foreign key/);
  await db.exec(`insert into orders(id,order_name,arrived,placed_at_pickup) values('${id(301)}','New',false,false)`);
  target=301;
  await db.exec(`insert into purchases(id,order_id,customer_name,price,pickup_point) values('${id(990)}','${id(target)}','Test',10,'من نقطة الاستلام')`);
  const ready=async()=> (await db.query("select ready_for_pickup from purchases where id=$1",[id(990)])).rows[0].ready_for_pickup;
  await call(801,"waiting",30,4);
  let order=(await db.query("select * from public.orders where id=$1",[id(target)])).rows[0];
  assert.equal(order.purchase_stage,"waiting");
  assert.equal(Number(order.gift_card_amount),30);
  assert.equal(Number(order.additional_spending_amount),4);
  assert.equal(Number(order.spent_amount),34);
  assert.equal((await db.query("select count(*)::int n from public.order_stage_cost_events where stage='waiting'")).rows[0].n,1);
  await call(801,"waiting",30,4);
  assert.equal((await db.query("select count(*)::int n from public.order_lifecycle_operations where order_id=$1",[id(target)])).rows[0].n,1);

  await db.exec("truncate hits");
  await call(811,"waiting",31,3);
  assert.deepEqual((await db.query("select name from hits")).rows,[{name:"order-hook"}]);
  await db.exec("truncate hits");
  await call(812,"waiting",31,3);
  assert.deepEqual((await db.query("select name from hits")).rows,[]);
  assert.equal((await db.query("select count(*)::int n from order_stage_cost_events where event_type='corrected' and amount_delta=0")).rows[0].n,1);
  await assert.rejects(db.exec(`update orders set spent_amount=99 where id='${id(target)}'`),/lifecycle RPC/);
  await assert.rejects(call(799,"arrived"));
  await call(802,"arrived",null,null,6,"card");
  order=(await db.query("select * from public.orders where id=$1",[id(target)])).rows[0];
  assert.equal(order.purchase_stage,"arrived");
  assert.equal(Number(order.postal_fee),6);
  assert.equal((await db.query("select count(*)::int n from public.home_cash_transactions where order_id=$1 and kind='expense'",[id(target)])).rows[0].n,0);

  await assert.rejects(call(803,"arrived",null,null,1,"home",false,true),/رصيد مصاري البيت غير كافٍ/);
  assert.equal((await db.query("select count(*)::int n from public.order_lifecycle_operations where request_id=$1",[id(803)])).rows[0].n,0);

  await db.exec("update public.home_cash_transactions set amount=5 where kind='tracking_started'");
  await call(804,"arrived",null,null,5,"home",false,true);
  assert.equal(Number((await db.query("select sum(amount) n from public.home_cash_transactions")).rows[0].n),0);
  await call(805,"arrived",null,null,5,"card",false,true);
  assert.equal(Number((await db.query("select sum(amount) n from public.home_cash_transactions")).rows[0].n),5);
  await call(806,"arrived",null,null,5,"home",false,true);
  assert.equal(await ready(),false);
  await db.exec(`update orders set placed_at_pickup=true where id='${id(target)}'`);
  assert.equal(await ready(),true);
  await call(820,"waiting",31,3);
  assert.equal(await ready(),false);
  await call(821,"arrived",null,null,5,"home");
  assert.deepEqual((await db.query("select event_type from order_stage_cost_events where request_id=$1 order by sequence",[id(806)])).rows.map(x=>x.event_type),["reversed","recorded"]);
  assert.equal(Number((await db.query("select sum(amount) n from public.home_cash_transactions")).rows[0].n),0);
  await db.exec("truncate hits");
  await call(807,"arrived",32,5,5,"home",false,false,true,3);
  assert.equal((await db.query("select * from hits where name='readiness_hit'")).rows.length,0);
  assert.equal((await db.query("select * from hits where name='profit_hit'")).rows.length,2);
  order=(await db.query("select * from public.orders where id=$1",[id(target)])).rows[0];
  assert.equal(order.purchase_stage,"arrived");
  assert.equal(Number(order.spent_amount),37);
  assert.equal(Number(order.misc_deduction),3);
  assert.equal(Number(order.postal_fee),5);
  assert.equal((await db.query("select count(*)::int n from public.home_cash_transactions where order_id=$1 and kind='expense'",[id(target)])).rows[0].n,2);
  assert.equal((await db.query("select count(*)::int n from public.home_cash_transactions t join public.home_cash_transactions r on r.reverses_id=t.id where t.order_id=$1 and t.kind='expense'",[id(target)])).rows[0].n,1);
  await db.exec("insert into public.home_cash_transactions(kind,amount,category,quantity,note) values('expense',-10,'pins',1,'fixture balance reduction')");
  await call(808,"preparing",null,null,null,null,true);
  order=(await db.query("select * from public.orders where id=$1",[id(target)])).rows[0];
  assert.equal(order.purchase_stage,"preparing");
  assert.equal(Number(order.spent_amount),0);
  assert.equal(Number(order.postal_fee),0);
  assert.equal(Number((await db.query("select sum(amount) n from public.home_cash_transactions")).rows[0].n),-5,
    "a legitimate reversal can leave Home cash negative");

  await identity(2);
  await assert.rejects(call(806,"waiting",1,1),/متاح لرهف فقط/);
});
