import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import {paymentDatabase,id,sqlFile} from "./helpers/payment-database.mjs";

export async function install(db){
  await db.exec("alter table orders add column placed_at_pickup_at timestamptz");
  for(const f of ["20261025040000_add_order_misc_deduction.sql","20261106000000_location_readiness_and_pickup_actor.sql","20261106010000_home_recipients_and_cash_log_views.sql","20261109000000_add_full_pickup_confirmation.sql","20261109020000_defer_home_cash_until_collection.sql","20270101000000_order_lifecycle_costs.sql","20270101010000_profit_payout_notes.sql"])await db.exec(await sqlFile(f));
  const def=(await db.query("select pg_get_functiondef('get_profit_balances()'::regprocedure) as body")).rows[0].body;
  await db.exec(def.replace("t.party=p.party","t.party = p.party"));
  const sql=await sqlFile("20270102000000_finance_events.sql");
  const snapshot=async()=> (await db.query("select (select sum(amount) from home_cash_transactions) cash,jsonb_agg(t order by party) as profits from get_profit_balances() t")).rows;
  const initial=await snapshot();
  await db.exec(sql.replace("commit;","rollback;"));
  assert.deepEqual(await snapshot(),initial);
  await db.exec(sql);
  assert.deepEqual(await snapshot(),initial);
}

test("collection snapshots, staff limits and linked reversals", async t=>{
 const {db,identity}=await paymentDatabase();
 t.after(()=>db.close());
 await install(db);
 const pay=(n,value)=>db.query("select record_purchase_payment($1,$2,$3,true,false)",[id(n),id(100),value]);
 await identity(2);
 await db.query("select confirm_full_purchase_receipt($1,$2,false)",[id(966),id(102)]);
 await assert.rejects(pay(910,1));
 await identity(1);
 await pay(911,5);
 await pay(912,4);
 const collect=(key=950)=>db.query("select collect_purchase_payments($1,false,$2)",[[id(100)],id(key)]);
 await identity(2);
 await db.query("select confirm_full_purchase_receipt($1,$2,false)",[id(967),id(100)]);
 assert.equal(Number((await db.query("select received_amount from purchases where id=$1",[id(100)])).rows[0].received_amount),9);
 await identity(1);
 await collect();await collect();
 const events=async()=> (await db.query("select * from finance_events order by created_at")).rows;
 const [receipt]=await events();
 assert.equal((await events()).length,1);
 assert.equal(receipt.details.length,2);
 assert.equal(Number(receipt.amount),9);
 const undo=(kind,key,n)=>db.query("select finance_action($1,$2,'fixture',$3)",[kind,key,n]);
 await assert.rejects(undo("collection_reverse",receipt.id,-8));
 await undo("collection_reverse",receipt.id,-9);
 await assert.rejects(undo("collection_reverse",receipt.id,-9));
 assert.deepEqual((await db.query("select picked_up,received_amount::int,remitted_amount::int from purchases where id=$1",[id(100)])).rows[0],{picked_up:true,received_amount:9,remitted_amount:0});
 await collect(951);
 const profit=async()=>Number((await db.query("select balance from get_profit_balances() where party='mira'")).rows[0].balance);
 const start=await profit();
 await db.query("select record_profit_payout_with_note($1,'mira',1,true,null,'fixture')",[id(920)]);
 await undo("payout",id(920),1);
 assert.equal(await profit(),start);
 await assert.rejects(undo("payout",id(920),1));
 await db.query("select record_home_cash_expense($1,'bags',2,1,null)",[id(930)]);
 await db.query("select finance_action('correction',$1,null,-1,3)",[id(930)]);
 const latest=(await events()).at(-1);
 await undo("expense",latest.details.replacement,3);
 await db.query("select cancel_purchase_payment($1,'test',5)",[id(911)]);
 await assert.rejects(undo("collection_reverse",(await events()).filter(e=>e.kind==="collection").at(-1).id,-9));
 await db.query("select transition_order_lifecycle($1,$2,'arrived',p_postal_fee=>0,p_postal_source=>'card')",[id(10),id(981)]).catch(()=>{});
 await db.exec("reset role");
 await pay(913,1);
 await collect(951);
 assert.equal(Number((await db.query("select remitted_amount from purchases where id=$1",[id(100)])).rows[0].remitted_amount),4);
 const report=(await db.query(await readFile(new URL("../supabase/maintenance/reconcile-finance.sql",import.meta.url),"utf8"))).rows[0].reconciliation;
 assert.equal(report.collection_review,null);
 assert.equal(report.duplicate_cash_links,0);
 for(const role of [2,3,4,5,6,7]){
  await identity(role);
  await assert.rejects(collect());
  await assert.rejects(undo("payout",id(920),1));
 }
});
