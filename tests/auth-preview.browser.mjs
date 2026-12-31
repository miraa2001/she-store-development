import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.AUTH_PLAYWRIGHT || 'playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.AUTH_CHROME});try{
const p=await b.newPage();p.setDefaultTimeout(7500);
const base='http://127.0.0.1:5197/';
let role='viewer',email='reem@she-store.com',passwordAttempts=0,logout=0,fail=true;
const expiry=Math.floor(Date.now()/1000)+3600;
const user=()=>({id:"user",email});
const session=()=>({access_token:'e30.'+Buffer.from(JSON.stringify({sub:"user",email,role:"authenticated",exp:expiry})).toString("base64url")+'.fixture',refresh_token:'local',expires_in:3600,expires_at:expiry,token_type:'bearer',user:user()});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{
const u=new URL(r.request().url());
if(u.origin===base.slice(0,-1)&&r.request().method()==='GET')return r.continue();
if(u.origin!=="https://fixture.invalid")return r.abort();
if(u.pathname==='/auth/v1/token'){passwordAttempts++;email=r.request().postDataJSON().email;return fail?r.fulfill({status:400,json:{error:"invalid_grant",error_description:"invalid password"}}):r.fulfill({json:session()})}
if(u.pathname==='/auth/v1/logout'){logout++;return r.fulfill({status:204})}
if(r.request().method()!=='GET')return r.abort();
return r.fulfill({json:u.pathname==='/auth/v1/user'?user():u.pathname.endsWith('user_roles')?{role}:[]});
});
await p.goto(base+'#/?redesign=1');
await p.locator('.she-wait').first().waitFor({state:'attached',timeout:2000}).catch(()=>{});
const check=async(name)=>{
for(const width of [1440,768,390,320]){
await p.setViewportSize({width,height:width>700?910:780});
await p.locator('.gate-submit').waitFor();
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await p.waitForTimeout(680);if(process.env.AUTH_SHOTS && (width===1440||width===390))await p.screenshot({path:process.env.TEMP+'/m6-'+name+width+'.png'});
}};
await check('welcome');await p.locator('.gate-submit').click();await p.locator('#gate-user').waitFor();
assert(p.url().includes('/login?redesign=1'));await check('login');
const submit=()=>p.locator('button[type=submit]').click();
await submit();await p.locator('[role=alert]').waitFor();assert.equal(passwordAttempts,0);
await p.locator('#gate-user').fill('reem');await p.locator('#gate-pass').fill('fixture');
await p.locator('.gate-field button').click();assert.equal(await p.locator('#gate-pass').getAttribute('type'),'text');
await p.locator('.gate-remember').click();await submit();
await p.getByText(/invalid password/).waitFor();
assert.equal(email,'reem@she-store.com');
await p.goto(base+'#/login?redesign=1&next='+encodeURIComponent('/finance?view=profits'));
assert(await p.locator('.gate-remember input').isChecked());
await p.locator('.gate-art a').click();
await p.locator('.gate-welcome').waitFor();
await p.goto(base+'#/login?redesign=1&next='+encodeURIComponent('/finance?view=profits'));
fail=false;
await p.locator('#gate-user').fill('reem');await p.locator('#gate-pass').fill('fixture');await submit();
await p.waitForURL(/finance\?view=profits&redesign=1/);
await p.locator('.fw-state').waitFor();
await p.goto(base+'#/login?redesign=1&next='+encodeURIComponent('/collections'));
await p.waitForURL(/collections\?redesign=1/);
await p.goto(base+'#/?redesign=1');await p.waitForURL(/orders\?redesign=1/);
await p.evaluate(()=>localStorage.clear());
await p.goto(base+'#/login?redesign=1');await p.reload();
role='pickup';await p.locator('#gate-user').fill('laaura');await p.locator('#gate-pass').fill('fixture');await submit();
await p.locator('[role=alert]').waitFor();assert(logout>0);
await p.goto(base+'#/login');await p.reload();await p.locator('input[type=password]').first().waitFor();
assert.equal(await p.locator('.she-gate').count(),0);
assert.deepEqual(errors,[]);console.log("PASS isolated auth");
}finally{await b.close()}})()
