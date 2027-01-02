// Run explicitly with FINANCE_PLAYWRIGHT pointing to an installed Playwright package.
// Every Supabase request is intercepted; this test cannot mutate live financial data.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.FINANCE_PLAYWRIGHT || "playwright");
const output = process.env.TEMP;
const base = process.env.FINANCE_BASE || "http://127.0.0.1:5185";
const mode = process.env.FINANCE_PREVIEW || "workspace";
const url = base + "/#/finance?" + mode + "=1";
const fixtures = {
  finance_events: [],
  personal_settlements: [],
  orders: [{ id: "o1", order_name: "rahafshein36@outlook.com", order_date: "2026-11-27", created_at: "2026-12-17T12:00:00Z", home_profit_percent: 35, rahaf_profit_percent: 30, mira_profit_percent: 35, home_profit_deduction: 13, rahaf_profit_deduction: 0, mira_profit_deduction: 223, spent_amount: 250, postal_fee: 15, misc_deduction: 3, marketing_fee: 2, shein_type: "normal", order_type: "shein" }],
  purchases: [
    { id: "p1", order_id: "o1", customer_name: "تالا موسى", price: 500, paid_price: 450, received_amount: 150, remitted_amount: 100, pickup_point: "من البيت", picked_up: true, picked_up_at: "2026-12-17T09:00:00Z", collected: false },
    { id: "p2", order_id: "o1", customer_name: "سالي صياغ", price: 250, paid_price: 200, received_amount: 0, remitted_amount: 0, pickup_point: "من نقطة الاستلام - مريمتي", picked_up: false, collected: false },
    { id: "p3", order_id: null, customer_name: "مشتريات غير معيّنة", price: 9.76, paid_price: null, received_amount: 0, remitted_amount: 0, pickup_point: "من البيت", picked_up: false, collected: false }
  ],
  instant_pickups: [{ id: "i1", customer_name: "استلام فوري", price: 25, received_amount: 10, remitted_amount: 0, pickup_point: "توصيل", picked_up: false }],
  home_cash_transactions: [
    { id: "t1", kind: "receipt", amount: 500, source: "home", customer_name: "تالا موسى", order_name: "rahafshein36@outlook.com", created_at: "2026-12-16T12:00:00Z" },
    { id: "t2", kind: "expense", amount: -100, source: "home", category: "bags", note: "أكياس وستكرات", created_at: "2026-12-17T12:00:00Z" },
    { id: "t3", kind: "receipt_adjustment", amount: -600, source: "home", note: "تصحيح تحصيل سابق", created_at: "2026-12-17T13:00:00Z" }
  ],
  order_profit_accruals: [{ order_id: "o1", order_name: "rahafshein36@outlook.com", home_profit: 120, rahaf_profit: 114, mira_profit: -90, home_deduction: 13, rahaf_deduction: 0, mira_deduction: 223 }],
  profit_payouts: [{ id: "out1", party: "home", amount: 20, deduct_home_cash: true, home_recipient: "reem", created_at: "2026-12-17T08:00:00Z" }],
  purchase_payments: [{ id: "pay1", purchase_id: "p1", amount: 150, created_at: "2026-12-17T09:00:00Z", remitted_at: null, cash_transaction_id: "t1" }]
};
const balances = [{ party: "home", earned: 120, paid: 20, balance: 100 }, { party: "rahaf", earned: 114, paid: 0, balance: 114 }, { party: "mira", earned: -90, paid: 0, balance: -90 }];
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let mutations = 0;
const errors = [];
async function createPage(email = "rahaf@she-store.com", role = "admin") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `e30.${Buffer.from(JSON.stringify({ sub: "user", email, role: "authenticated", exp: expiry })).toString("base64url")}.signature`;
  await context.addInitScript(({ jwt, expiry, email }) => localStorage.setItem("sb-fixture-auth-token", JSON.stringify({ access_token: jwt, refresh_token: "mock-only", expires_at: expiry, expires_in: 3600, token_type: "bearer", user: { id: "user", email } })), { jwt, expiry, email });
  let financeReads = 0;
  await context.route("**/*", async route => {
    const origin = new URL(route.request().url()).origin;
    if (origin===base) return route.continue();
    if (origin!=="https://fixture.invalid") return route.abort();
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body;
    if (path === "/auth/v1/user") body = { id: "user", email };
    else if (path === "/rest/v1/user_roles") body = { role };
    else if (path === "/rest/v1/rpc/get_home_cash_activity_view") body = fixtures.home_cash_transactions;
    else if (path === "/rest/v1/rpc/get_profit_balances") { financeReads++; body = balances; }
    else if (path === "/rest/v1/rpc/household_balances") body=["reem","rawand","mama"].map(party=>({party,earned:0,paid:0,balance:0}));
    else if (path === "/rest/v1/rpc/get_home_cash_summary") { financeReads++; body = { balance: -200 }; }
    else if (request.method() === "GET" && fixtures[path.split("/").pop()]) { financeReads++; body = fixtures[path.split("/").pop()]; }
    else { mutations++; return route.abort(); }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return { page, context, reads: () => financeReads };
}
try {
  const { page, context } = await createPage();
  if(mode==="redesign"){
    await page.goto(base+"/#/finance");
    await page.locator(".fw-preview .fw-cash-module").waitFor();
    await page.goto(base+"/#/finance?legacy=1");
    assert.match(page.url(), /legacy=1/);
    await page.locator(".finance-page").first().waitFor();
    assert.equal(await page.locator(".fw-workspace").count(),0);
    await page.goto(base+"/#/finance?workspace=1");
    await page.locator(".fw-cash-module .fw-money").waitFor();
    assert.equal(await page.locator(".fw-preview").count(),0);
    await page.locator('.fw-tabs').waitFor();

  }
  await page.goto(url);
  if(mode==="redesign"){
    page.setDefaultTimeout(5000);
    const modal=page.locator("dialog.fa-dialog");
    const close=()=>modal.locator("header button").click();
    await page.locator(".m5-cash-module a[href*=cash], .fw-cash-module a[href*=cash]").first().click();
    await modal.locator("input[type=number]").fill("15");
    assert.match(await modal.innerText(),/15/);
    await modal.locator("button[type=submit]").click();
    await modal.locator("[role=alert]").first().waitFor();
    assert.equal(await modal.locator("form").isVisible(),false);
    await page.keyboard.press("Escape");
    assert.equal(await modal.locator("input[type=number]").inputValue(),"15");
    const ids=[];
    await context.route("https://fixture.invalid/rest/v1/rpc/record_home_cash_expense",route=>{
      ids.push(route.request().postDataJSON().p_request_id);
      return route.fulfill({status:400,json:{code:"P0001",message:"fixture rejection"}});
    });
    for(let i=0;i<2;i++){
      await modal.locator("button[type=submit]").click();
      await modal.locator("footer button").last().click();
      await modal.locator(".home-cash-form-error").waitFor();
    }
    assert.ok(ids[0] && ids[0]===ids[1]);
    await close();
  }
  await page.waitForURL(url);
  await page.getByRole("heading", { name: mode==="redesign"?"المالية":"المساحة المالية", exact:true }).waitFor();
  await page.locator(".fw-cash-module .fw-money").waitFor();
  if (mode === "redesign") {
    const amounts=await page.locator(".fw-cash-module > .fw-money, .fw-metric > .fw-money, .m5-party .fw-money, .m5-total .fw-money")
      .evaluateAll(nodes => nodes.map(n => Number(n.textContent.replace(/[^0-9.-]/g,""))));
    assert.deepEqual(amounts, [-200,60,524.76,...balances.map(b=>b.balance),124]);
    assert.equal(await page.locator(".fw-workspace h1").count(),0);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.locator(".fw-heading").evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector(".fw-tabs").getBoundingClientRect().top));
    await page.setViewportSize({width:1440,height:1000});
    assert.equal(await page.locator(".m5-chart circle").count(), fixtures.home_cash_transactions.filter(t=>Number(t.amount)!==0).length);
    assert.equal(await page.locator(".fw-tabs button").count(),7);
  }
  assert.match(await page.locator(".fw-cash-module").innerText(), /-200\.00/);
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({ path: join(output, "she-finance-desktop.png"), fullPage: true });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(await overflow(), false, "Desktop has horizontal page overflow");
  if(mode==="redesign"){
    await page.locator(".m5-party").last().click();
    await page.locator(".fw-profile-stats").first().waitFor();
    assert.match(page.url(), /redesign=1&view=profits/);
    await page.locator(".fw-tabs button").first().click();
    await page.locator(".fw-cash-module").waitFor();
  }
  await page.getByRole("button", { name: "الديون", exact: true }).click();
  assert.equal(await page.locator(".fw-payment").count(), 4, "Unreceived and unassigned debt must appear");
  await page.getByRole("button", { name: "التحصيل", exact: true }).click();
  assert.equal(await page.locator(".fw-payment").count(), 2);
  await page.getByRole("button", { name: "الأرباح", exact: true }).click();
  if(mode==="redesign"){
    assert.match(page.url(), /redesign=1/);
    assert.equal(await page.locator(".fw-profile").count(),3);
  }
  await page.locator(".fw-profile").last().click();
  assert.match(await page.locator(".fw-profile").last().innerText(), /-90\.00/);
  assert.match(await page.locator(".fw-profile-stats").first().innerText(), /223\.00/);
  await page.getByRole("heading", { name: "الملف المالي · ميرا" }).waitFor();
  if(mode==="redesign"){
    await page.locator("a[href*=profits].fw-command").click();
    const dialog=page.locator(".fa-dialog");
    await dialog.locator("select").first().selectOption("rahaf");
    await dialog.locator(".fa-all").click();
    assert.equal(await dialog.locator("input").inputValue(),"114");
    await dialog.locator("input").fill("25");
    await dialog.locator("select").last().selectOption("yes");
    assert.match(await dialog.locator(".fa-impact").last().innerText(),/25/);
    await dialog.locator("select").last().selectOption("no");
    assert.match(await dialog.locator(".fa-impact").last().innerText(),/بدون تغيير/);
    await dialog.locator("button[type=submit]").click();
    await dialog.getByText(/لن يتغيّر/).waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "الطلبات", exact: true }).click();
  await page.locator(".fw-order summary").click();
  const net=await page.locator(".fw-order summary .fw-money").allTextContents();
  assert.deepEqual(net.map(x=>Number(x.replace(/[^0-9.-]/g,""))),[650,270,380]);
  assert.match(await page.locator(".fw-order-detail").innerText(), /غير مفصّل/);
  if(mode==="redesign"){
    await page.setViewportSize({width:320,height:680});
    const dialog=page.locator(".fa-dialog");
    const shares=page.locator(".fw-order .fa-shares bdi");
    assert.deepEqual(await shares.allTextContents().then(xs=>xs.map(x=>parseFloat(x))),[120,120,114,114,-90,-90]);
    await page.locator(".fa-tools button").first().click();
    await dialog.locator("input").first().fill("260");
    assert.match(await dialog.innerText(),/370/);
    await page.keyboard.press("Escape");
    await page.locator(".fa-tools button").last().click();
    await dialog.locator("input").first().fill("25");
    assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.equal(await dialog.locator(".fa-shares bdi").nth(1).innerText(),"—");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.setViewportSize({width:1440,height:1000});
    fixtures.order_profit_accruals[0].mira_profit=-80;
    await page.reload();
    await page.locator(".fw-order summary").click();
    assert.deepEqual(await shares.allTextContents().then(xs=>xs.slice(-2).map(x=>parseFloat(x))),[-80,-90]);
    fixtures.order_profit_accruals[0].mira_profit=-90;
    await page.reload();
  }
  await page.getByRole("button", { name: "السجل المالي", exact: true }).click();
  if(mode==="redesign"){
    await page.locator(".fw-event").filter({hasText:"أكياس"}).locator("summary").click();
    await page.locator(".fw-event .fa-tools button").click();
    await page.locator(".fa-dialog").getByText(/100/).first().waitFor();
    await page.locator(".fa-dialog .fa-body button").click();
    await page.locator(".fa-dialog").getByText(/إعادة/).last().waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.getByRole("searchbox").first().fill(fixtures.home_cash_transactions[0].customer_name);
    assert.equal(await page.locator(".fw-event").count(),1);
    await page.getByRole("searchbox").first().fill("");
  }
  await page.locator(".fw-event summary").first().click();
  assert.match(await page.locator(".fw-event-detail").first().innerText(), /المبلغ قبل العملية/);
  await page.getByRole("button", { name: "التقارير", exact: true }).click();
  await page.getByLabel("من", { exact: true }).fill("2026-11-01");
  await page.getByLabel("إلى", { exact: true }).fill("2026-11-30");
  assert.equal(await page.locator(".fw-section tbody tr").count(), 1, "Actual order_date must control reports");
  const excelDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Excel", exact: true }).click();
  assert.equal((await readFile(await (await excelDownload).path())).subarray(0, 2).toString(), "PK");
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  const pdfBytes = await readFile(await (await pdfDownload).path());
  assert.equal(pdfBytes.subarray(0, 5).toString(), "%PDF-");

  const pdfjsRoot = join(process.env.FINANCE_PLAYWRIGHT || require.resolve("playwright/package.json"), "..", "pdfjs-dist", "build");
  await context.route("**/__finance_pdfjs.mjs", async (route) => route.fulfill({ contentType: "application/javascript", body: await readFile(join(pdfjsRoot, "pdf.mjs"), "utf8") }));
  await context.route("**/__finance_pdfjs.worker.mjs", async (route) => route.fulfill({ contentType: "application/javascript", body: await readFile(join(pdfjsRoot, "pdf.worker.mjs"), "utf8") }));
  const pdfPage = await context.newPage();
  await context.route("**/__finance_pdf_viewer", (route) => route.fulfill({ contentType: "text/html", body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>' }));
  await pdfPage.goto(base+"/__finance_pdf_viewer");
  const pdfText = await pdfPage.evaluate(async (base64) => {
    const pdfjs = await import("/__finance_pdfjs.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/__finance_pdfjs.worker.mjs";
    const document = await pdfjs.getDocument({ data: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)) }).promise;
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1.5 });
    window.document.body.innerHTML = '<canvas id="report"></canvas>';
    const canvas = window.document.querySelector("canvas");
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    return (await page.getTextContent()).items.map((item) => item.str).join(" ");
  }, pdfBytes.toString("base64"));
  await pdfPage.locator("canvas").screenshot({ path: join(output, "she-finance-arabic-pdf.png") });
  assert.match(pdfText.normalize("NFKC"), /[\u0600-\u06ff]/, "PDF must contain Arabic text rather than placeholder glyphs");
  assert(pdfText.normalize("NFKC").includes("شي ستور"), "PDF heading must retain the correct Arabic word order");
  await pdfPage.close();

  for (const width of [390, 320, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const view of ["نظرة عامة", "الأرباح", "الطلبات", "التحصيل", "الديون", "السجل المالي", "التقارير"]) {
      await page.getByRole("button", { name: view, exact: true }).click();
      assert.equal(await overflow(), false, `Overflow at ${width}px in ${view}`);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "نظرة عامة", exact: true }).click();
  await page.getByRole("button", { name: "فتح العمليات المالية" }).click();
  await page.screenshot({ path: join(output, "she-finance-mobile.png"), fullPage: true });
  if(mode==="redesign"){
    await page.keyboard.press("Escape");
    for(const email of ["rawand","maryamti","nablus"]){
      const staff=await createPage(email+"@she-store.com",email==="rawand"?"viewer":"pickup");
      await staff.page.goto(url);
      await staff.page.locator(".fw-state").waitFor();
      assert.equal(staff.reads(),0);
      await staff.context.close();
    }
  }
  await context.close();
  const denied = await createPage("reem@she-store.com", "viewer");
  await denied.page.goto(url);
  await denied.page.getByRole("heading", { name: "لا توجد صلاحية" }).waitFor();
  assert.equal(denied.reads(), 0, "Unauthorized profile must not query financial tables");
  await denied.context.close();
  const guest=await browser.newPage();
  await guest.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  await guest.goto(url);
  await guest.locator(".fw-state, .login-page, form").first().waitFor();
  assert.equal(await guest.locator(".fw-view").count(),0);
  await guest.close();
  assert.equal(mutations, 0);
  if (mode === "redesign") assert.match(page.url(), /redesign=1/);
  assert.deepEqual(errors, []);
  console.log("PASS: seven tabs, debt/collection scope, profiles, order dates, negative cash, 1440/768/390/320px layouts, Rahaf-only reads, zero mutations.");
  console.log(`Screenshots: ${join(output, "she-finance-desktop.png")} and ${join(output, "she-finance-mobile.png")}`);
} finally { await browser.close(); }
