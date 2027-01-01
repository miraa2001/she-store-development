// Start Vite locally on 5197 with VITE_SUPABASE_URL=https://fixture.invalid
// and a dummy anon key. No external requests are allowed.
const {chromium}=require(process.env.PICKUP_PLAYWRIGHT || 'playwright'), assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch(process.env.PICKUP_CHROME ? {executablePath:process.env.PICKUP_CHROME}:{});
try{

const orders=[1,2].map(n=>({id:'order000'+n,order_name:'طلبية #'+(6058-n),created_at:'2026-12-24T12:00:00Z',arrived:n===1,placed_at_pickup:true,placed_at_pickup_at:"2026-12-24T13:00:00Z",order_date:"2026-12-24",purchases:[{collected:false,ready_for_pickup:true,pickup_point:'من البيت'}]}));
const initialPurchases=Array.from({length:12},(_,i)=>({id:'item'+i,order_id:orders[0].id,customer_id:'c1',customer_name:['ليان حماد','سارة خليل','نور عواد','تالا حسن'][i%4],qty:i+2,price:312-i*12,paid_price:305-i*12,pickup_point:i%2?'من نقطة الاستلام':'من البيت',note:'الحقيبة باللون البني',purchase_links:i===3?[{url:'https://example.invalid'}]:[],purchase_images:[],collected:false,ready_for_pickup:true,picked_up:i%3!==0,received_amount:i%3===0?0:i%3===1?50:305-i*12,remitted_amount:0,picked_up_at:i%3?'2026-12-25T10:00:00Z':null,picked_up_by_email:'operator@fixture.invalid',purchase_payments:i%3?[{id:'p'}]:[]}));
for(const [width,height] of [[1366,900],[390,844]]){
const viewport={width,height};
for(const role of ['rahaf','reem','rawand','tulkarmgher','off']){
const purchases=structuredClone(initialPurchases);
 const p=await browser.newPage({viewport,serviceWorkers:'block'});p.setDefaultTimeout(12000);
 const email=(role==='off'?'rahaf':role)+'@she-store.com',exp=Math.floor(Date.now()/1000)+3600;
 const jwt='e30.'+Buffer.from(JSON.stringify({sub:'user',email,exp,role:'authenticated'})).toString('base64url')+'.signature';
 await p.addInitScript(({email,exp,jwt})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:jwt,refresh_token:'fake',expires_at:exp,expires_in:3600,token_type:'bearer',user:{id:'user',email}})),{email,exp,jwt});

 let calls=[],errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url()),path=u.pathname;
if(u.origin==='http://127.0.0.1:5197')return route.continue();
if(u.hostname!=='fixture.invalid')return route.abort();
if(path.includes('/storage/'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScL1WQAAAABJRU5ErkJggg==','base64')});
const rpc=path.split('/rpc/')[1];
if(rpc){const body=req.postDataJSON(),purchase=purchases.find(x=>x.id===body.p_id)||purchases[0];calls.push(rpc);await new Promise(res=>setTimeout(res,150));
if(rpc==='record_purchase_payment'&&calls.filter(x=>x===rpc).length===2)return route.fulfill({json:{purchase:{...purchase,picked_up:true,received_amount:20},changed_receipt:false}});
if(rpc==='confirm_full_purchase_receipt'){
  if(role==='tulkarmgher'){assert.equal(body.p_instant,true);assert.equal(body.p_id,'instant-first');return route.fulfill({json:{purchase:{...purchase,id:body.p_id,picked_up:true},changed_receipt:false}})}
  Object.assign(purchase,{picked_up:true,received_amount:purchase.paid_price,picked_up_at:orders[0].created_at});
  return route.fulfill({json:{purchase,changed_receipt:false}});
}
if(rpc==='collect_purchase_payments')return route.fulfill({json:50});
if(rpc==='confirm_pickup_staff_receipt')return route.fulfill({json:{purchase:{...purchase,picked_up:true,received_amount:purchase.paid_price,picked_up_at:orders[0].created_at},changed_receipt:false}});
if(rpc==='get_purchase_payment_state')return route.fulfill({json:{purchase,payments:[{id:"entry",amount:50,created_at:orders[0].created_at}]}});
return route.fulfill({status:400,json:{message:'fixture failure'}})}
if(u.hostname!=='fixture.invalid'||req.method()!=='GET')return route.abort();
const loc=(u.searchParams.get('pickup_point')||'eq.من نقطة الاستلام').slice(3);
const items=purchases.map((x,i4)=>({...x,pickup_point:u.searchParams.get("pickup_point")?loc:i4%2?"نقطة استلام نابلس":"من نقطة الاستلام"}));
if(path.endsWith('/purchases')&&!u.searchParams.get('pickup_point')&&u.searchParams.get('order_id')?.startsWith('eq.'))items[0].pickup_point='من البيت';
const json=path.endsWith('/user')?{id:'user',email}:path.endsWith('/user_roles')?{role:role==='off'?'rahaf':role==='tulkarmgher'?'pickup':role}:path.endsWith('/orders')?orders:path.endsWith('/purchases')?items:path.endsWith('/instant_pickups')?[{...items[1],id:'instant-first',customer_name:'فوري',picked_up:false,received_amount:0,created_at:'2030-01-01T00:00:00Z'}]:[];
return route.fulfill({json});
});
try{
await p.goto('http://127.0.0.1:5197/#/pickup-dashboard'+(role==='off'?'?legacy=1':width===1366?'':'?redesign=1'),{waitUntil:'domcontentloaded',timeout:30000});

console.log(width,role);
if(role==='off'){await p.locator('.pickup-page').first().waitFor();assert.equal(await p.locator('.ss-ops').count(),0);continue}
const rows=p.locator('.ops-scroll tbody tr');
await rows.first().waitFor();
await p.evaluate(()=>document.fonts.ready);
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.ops-scroll')].some(el=>el.scrollWidth>el.clientWidth+2)),false);
if(role!=='rahaf')assert.equal(await p.locator('td>input[type=checkbox]').count(),0);
if(role==='tulkarmgher'){
assert.equal(await rows.count(),13);
assert.equal(await rows.first().getAttribute('data-id'),'instant-first');
assert.equal(await p.locator('.ops-stats,.ops-guide,.purchase-partial-toggle').count(),0);
assert.equal(await p.locator('th').filter({hasText:'التاريخ'}).count(),0);
const field=p.locator('main input[type=search]').first();
await field.fill('فوري');assert.equal(await rows.count(),1);await field.fill('');
const staffCheck=p.locator('tr[data-id="instant-first"] .pickup-cbx input').first();
await staffCheck.evaluate(el=>{el.click();el.click()});await p.waitForTimeout(1050);
assert.deepEqual(calls,['confirm_full_purchase_receipt']);assert.deepEqual(errors,[]);continue;
}
const badge=p.locator('nav.ops-locations button[aria-pressed=true] b');
const initialWaiting=await p.locator('tr[data-done=false]').count();
await p.waitForFunction(()=>document.querySelector('nav.ops-locations button[aria-pressed=true] b')?.textContent === String(document.querySelectorAll('tr[data-done=false]').length));
assert.equal(await badge.innerText(),String(await p.locator('tr[data-done=false]').count()));
const check=p.locator('tr[data-done=false] .pickup-cbx input').first();
const tick=()=>check.evaluate(el=>{el.click();el.click()});
assert.equal(await p.locator('.ss-ops main').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
if(role==='rawand'){assert.ok(await check.isDisabled());continue}

await tick();await p.waitForTimeout(1200);assert.equal(calls.filter(x=>x==='confirm_full_purchase_receipt').length,1);
assert.ok(!calls.includes('collect_purchase_payments'));
await p.waitForFunction(n=>document.querySelector('nav.ops-locations button[aria-pressed=true] b')?.textContent===String(n),initialWaiting-1);
if(role==='reem'){assert.equal(await p.locator('nav.ops-locations button').count(),2);continue;}
if(role==='rahaf'){
assert.equal(await p.locator('tr[data-done=false] td>input[type=checkbox]:enabled').count(),0);
await p.locator('td>input[type=checkbox]:enabled').first().click();
await p.locator('dialog[open]').waitFor();await p.keyboard.press('Escape');
assert.equal(calls.includes('collect_purchase_payments'),false);
await p.locator('td>input[type=checkbox]:enabled').first().click();
await p.locator('dialog[open] footer button').first().evaluate(el=>{el.click();el.click()});
await p.waitForTimeout(700);assert.equal(calls.filter(x=>x==='collect_purchase_payments').length,1);
await rows.nth(1).locator('.purchase-payment-actions button').first().click();await p.locator('.purchase-payment-entry').waitFor();await p.locator('.purchase-payment-entry button').click();assert.ok(await p.locator('.purchase-payment-cancel button').first().isDisabled());await p.keyboard.press('Escape');
await p.locator('.purchase-partial-toggle input').first().check();await p.locator('.purchase-payment-dialog input[type=number]').evaluate(el=>el.value);await p.locator('.purchase-payment-dialog input[type=number]').fill("20");await p.locator('.payment-primary').click();await p.locator('.purchase-payment-dialog [role=alert]').first().waitFor();assert.equal(calls.filter(x=>x==='record_purchase_payment').length,1);await p.locator('.payment-primary').click();await p.waitForTimeout(500);assert.equal(calls.filter(x=>x==='record_purchase_payment').length,2);await p.keyboard.press('Escape');
if(width<=400){await p.locator('.mini').click();await p.locator('dialog aside a').first().waitFor();await p.keyboard.press('Escape')}
await p.locator('.ops-line select').first().selectOption('full');assert.equal(await rows.count(),5);
await p.locator('.ops-line select').first().selectOption('debt');assert.equal(await rows.count(),4);
await p.locator('.ops-line select').first().selectOption('all');
await p.locator('nav button').nth(4).click();await p.locator('.instant-pickup-group tr').last().waitFor();
assert.equal(await rows.count(),1);await p.locator('nav button').nth(3).click();
for(const [i,tab] of ['pickup','delivery','home'].entries()){
  const index=[1,2,0][i];
  await p.locator('nav').first().locator('button').nth(index).click();
  await p.waitForURL('**/*tab='+tab);
  await rows.first().waitFor();
  const expected=await p.locator('tr[data-done=false]').count();
  await p.waitForFunction(n=>document.querySelector('nav.ops-locations button[aria-pressed=true] b')?.textContent===String(n),expected);
}
await p.goto('http://127.0.0.1:5197/#/collections?redesign=1');await p.locator(".ops-group").first().waitFor();assert.equal(errors.length,0);await p.locator('.ops-group').nth(2).waitFor();console.log('passed',calls)
}
} catch(e){console.log(e.message.slice(0,230),(await p.locator('body').innerText()).slice(0,140));process.exitCode=1}finally{assert.equal(errors.length,0);await p.close()}
}}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
