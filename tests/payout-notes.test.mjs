import test from "node:test";
import assert from "node:assert/strict";
import {paymentDatabase,id,sqlFile} from "./helpers/payment-database.mjs";

test("payout notes survive retries without moving additional cash",async t=>{
  const {db,identity}=await paymentDatabase();
  t.after(()=>db.close());
  await db.exec("select record_profit_payout('"+id(600)+"','mira',1,false)");
  await db.exec(await sqlFile("20261106000000_location_readiness_and_pickup_actor.sql"));
  await db.exec(await sqlFile("20261106010000_home_recipients_and_cash_log_views.sql"));
  await db.exec(await sqlFile("20270101010000_profit_payout_notes.sql"));
  await db.exec("update home_cash_transactions set amount=50 where kind='tracking_started'");
  const pay=(note)=>db.query("select record_profit_payout_with_note($1,'home',2,true,'reem',$2)",[id(601),note]);
  await pay(" ملاحظة ");
  await pay("ملاحظة");
  await assert.rejects(pay("changed"));
  assert.deepEqual((await db.query("select note from profit_payouts order by id")).rows,[{note:null},{note:"ملاحظة"}]);
  assert.equal((await db.query("select sum(amount)::int cash from home_cash_transactions")).rows[0].cash,48);
  await identity(2);
  await assert.rejects(pay("ملاحظة"));
});
