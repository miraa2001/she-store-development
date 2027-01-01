import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { paymentDatabase, id, MARY, NABLUS, HOME, sqlFile } from "./helpers/payment-database.mjs";

test("pickup cutover keeps the existing receipt ledger and limits the new account",async t=>{
  const {db,identity}=await paymentDatabase();
  t.after(()=>db.close());
  const sql=await readFile(new URL("../supabase/maintenance/activate-tulkarmgher.sql",import.meta.url),"utf8");
  await db.exec(await sqlFile("20261109000000_add_full_pickup_confirmation.sql"));
  await db.exec(`reset role;
    alter table auth.users add column email_confirmed_at timestamptz default now(),add column deleted_at timestamptz,add column banned_until timestamptz;
    insert into auth.users(id,email) values('${id(9)}','tulkarmgher@she-store.com');
    update auth.users set banned_until=now()+interval '1 year' where id in ('${id(4)}','${id(5)}');
    select set_config('request.jwt.claim.sub','${id(1)}',false);
    select public.confirm_full_purchase_receipt('${id(800)}','${id(101)}',false);
    select public.confirm_full_purchase_receipt('${id(801)}','${id(201)}',true);
    select public.collect_purchase_payments(array['${id(101)}','${id(105)}']::uuid[],false);
    select public.collect_purchase_payments(array['${id(201)}']::uuid[],true);`);
  await db.exec(sql);
  await identity(9);
  const allowed=async point=>(await db.query("select public.can_read_purchase_payments($1) as payments,public.can_access_instant_pickup($1) as instant",[point])).rows[0];
  assert.deepEqual(await allowed(MARY),{payments:true,instant:true});
  for(const point of [NABLUS,HOME,MARY+" - مريمتي"])assert.deepEqual(await allowed(point),{payments:false,instant:false});
  const confirm=async (n,instant=false)=>db.query("select public.confirm_full_purchase_receipt($1,$2,$3)",[id(n+900),id(n),instant]);
  await assert.rejects(confirm(100));
  await confirm(103);await confirm(202,true);
  for(const n of [4,5]){await identity(n);assert.deepEqual(await allowed(MARY),{payments:false,instant:false});}
});
