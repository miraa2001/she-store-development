import test from "node:test";
import assert from "node:assert/strict";
import {paymentDatabase,id,sqlFile} from "./helpers/payment-database.mjs";

test("personal mixed settlement, household allocation and history",async t=>{
 const {db,identity}=await paymentDatabase();
 t.after(()=>db.close());
 await db.exec("alter table orders add column placed_at_pickup_at timestamptz; alter table purchases add column customer_id uuid");
 for(const f of ["20261025040000_add_order_misc_deduction","20261104000000_apply_full_party_profit_deductions","20261106000000_location_readiness_and_pickup_actor","20261106010000_home_recipients_and_cash_log_views","20261109000000_add_full_pickup_confirmation","20261109020000_defer_home_cash_until_collection","20270101000000_order_lifecycle_costs","20270101010000_profit_payout_notes","20270102000000_finance_events","20270102010000_profit_advances","20270103000000_personal_settlement"]) await db.exec(await sqlFile(f+".sql"));
 await db.exec(`insert into orders(id,order_name) values('${id(801)}','Personal');
 update orders set home_profit_percent=40,mira_profit_percent=40,rahaf_profit_percent=20,
 household='{"reem":{"pct":20,"manual":0},"rawand":{"pct":5,"manual":0},"mama":{"pct":15,"manual":0}}' where id='${id(801)}';
 insert into purchases(id,order_id,personal_owner,customer_name,price,paid_price,pickup_point)
 values('${id(802)}','${id(801)}','reem','ريم',80,60,'من البيت');`);
 const settle=(n=20)=>db.query("select settle_personal($1,$2,'reem',40,0,$3) r",[id(803),id(802),n]);
 await identity(2); await assert.rejects(settle());
 await identity(1); await assert.rejects(settle(19));
 await settle();
 const p=(await settle()).rows[0].r;
 assert.equal(p.received_amount,60);assert.equal(p.remitted_amount,40);assert.equal(p.collected,false);
 const a=(await db.query("select household_accounts from order_profit_accruals where order_id=$1",[id(801)])).rows[0].household_accounts;
 assert.deepEqual([a.reem.profit,a.rawand.profit,a.mama.profit],[-28,3,9]);
 assert.equal(Number((await db.query("select collect_purchase_payments($1,false,$2) total",[[id(802)],id(804)])).rows[0].total),20);
 await db.exec("reset role");
 await db.exec(`insert into purchases(id,order_id,personal_owner,customer_name,price,paid_price,pickup_point)
 values('${id(805)}','${id(801)}','mira','ميرا',60,40,'من البيت');`);
 await identity(1);
 const mixed=(await db.query("select settle_personal($1,$2,'mira',10,30,0) r",[id(806),id(805)])).rows[0].r;
 assert.equal(mixed.collected,true);
 const members=async()=>Object.fromEntries((await db.query("select * from household_balances()")).rows.map(r=>[r.party,Number(r.balance)]));
 assert.deepEqual(await members(),{reem:-20,rawand:5,mama:15});
 await db.query("select record_profit_payout($1,'home',50,false,'rawand')",[id(807)]);
 assert.deepEqual(await members(),{reem:-20,rawand:-45,mama:15});
 await db.query("select finance_action('payout',$1,'test',0)",[id(807)]);
 assert.deepEqual(await members(),{reem:-20,rawand:5,mama:15});
 await db.exec("reset role");
 await assert.rejects(db.exec("update orders set household='{}' where household is null"));
 assert.equal((await db.query("select count(*) n from home_cash_transactions where purchase_id=$1",[id(805)])).rows[0].n,0);
});
