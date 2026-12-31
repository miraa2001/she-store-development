import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { buildCashTimeline, buildOrderProfitability, buildPaymentPositions, cents, moneySum, orderDateInRange, paymentPosition, transactionInRange } from "../src/lib/financeWorkspaceModel.mjs";
import { buildFinanceReport } from "../src/lib/financeReports.mjs";
import { createExcelReport, createPdfReport } from "../src/lib/financeReportExport.js";
import { paymentDatabase, sqlFile } from "./helpers/payment-database.mjs";

async function workspaceAdapter() {
  const key = `workspaceTest${Math.random().toString(36).slice(2)}`;
  globalThis[key] = { buildCashTimeline, buildOrderProfitability, buildPaymentPositions, cents, moneySum };
  const source = (await readFile(new URL("../src/lib/financeWorkspace.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "");
  try {
    return await import(`data:text/javascript,${encodeURIComponent(`const sb = {}; const {buildCashTimeline, buildOrderProfitability, buildPaymentPositions, cents, moneySum} = globalThis[${JSON.stringify(key)}];\n${source}`)}`);
  } finally { delete globalThis[key]; }
}

test("workspace adapter paginates all records and never converts failed reads into empty balances", async () => {
  const { readFinanceTable } = await workspaceAdapter();
  const rows = Array.from({ length: 1001 }, (_, id) => ({ id }));
  const ranges = [];
  const query = { select() { return this; }, order() { return this; }, async range(from, to) { ranges.push([from, to]); return { data: rows.slice(from, to + 1) }; } };
  assert.equal((await readFinanceTable({ from: () => query }, "purchases")).length, 1001);
  assert.deepEqual(ranges, [[0, 499], [500, 999], [1000, 1499]]);
  query.range = async () => ({ error: new Error("Permission denied") });
  await assert.rejects(readFinanceTable({ from: () => query }, "purchases"), /Permission denied/);
});

test("workspace adapter requires confirmed cash, preserves RPC balances and fails closed on inconsistent reads", async () => {
  const { fetchFinanceWorkspace } = await workspaceAdapter();
  const balances = ["home", "rahaf", "mira"].map((party) => ({ party, earned: -10, paid: 5, balance: -15 }));
  let confirmedCash = { balance: -5 };
  const tableRows = { purchases: [{ id: "p", price: 42, received_amount: 0, remitted_amount: 0, picked_up: false }],
    home_cash_transactions: [{ id: "cash", amount: -5, created_at: "2026-12-17T10:00:00Z" }] };
  const client = { from(table) { return { select() { return this; }, order() { return this; }, async range() { return { data: tableRows[table] || [] }; } }; },
    async rpc(name) { return { data: name === "get_profit_balances" ? balances : confirmedCash }; } };
  const result = await fetchFinanceWorkspace(client);
  assert.equal(result.cash, -5);
  assert.equal(result.debt, 42);
  assert.equal(result.entitlement, -45);
  assert.equal(result.balances, balances);
  confirmedCash = null;
  await assert.rejects(fetchFinanceWorkspace(client), /تأكيد تتبع/);
  confirmedCash = { balance: 10 };
  await assert.rejects(fetchFinanceWorkspace(client), /أثناء القراءة/);
});

test("debt includes unreceived, unassigned, and instant purchases; collection is a different balance", () => {
  const purchases = [
    { id: "a", order_id: "order", price: 100, paid_price: 80, received_amount: 30, remitted_amount: 10, picked_up: false },
    { id: "b", order_id: null, price: 9.76, paid_price: null, received_amount: 0, remitted_amount: 0 }
  ];
  const instant = [{ id: "a", price: 20, received_amount: 5, remitted_amount: 0, picked_up: true }];
  const positions = buildPaymentPositions(purchases, instant, [{ id: "order", order_name: "Order", order_date: "2026-12-17" }]);
  assert.equal(moneySum(positions, "debt"), 74.76);
  assert.equal(moneySum(positions, "awaiting"), 25);
  assert.equal(positions[0].orderName, "Order");
  assert.equal(positions[1].orderName, "غير معيّن");
  assert.notEqual(positions[0].key, positions[2].key);
  assert.equal(paymentPosition({ price: 5, paid_price: 0, received_amount: 0, remitted_amount: 0 }).debt, 0);
  assert.equal(paymentPosition({ price: 5, received_amount: 8, remitted_amount: 8 }).debt, 0);
});

test("missing actual payments are not silently treated as no payments", () => {
  assert.throws(() => paymentPosition({ price: 10 }));
  for (const value of [undefined, null, "", "NaN", "Infinity", Number.MAX_VALUE]) assert.throws(() => cents(value));
  assert.equal(cents("9.76"), 976);
});

test("cash timeline preserves negative balances and calculates running totals before filtering", () => {
  const rows = [
    { id: "2", amount: -12, created_at: "2026-12-02T10:00:00Z", kind: "receipt_adjustment" },
    { id: "1", amount: 10, created_at: "2026-12-01T10:00:00Z", kind: "receipt" },
    { id: "3", amount: 2, created_at: "2026-12-02T10:00:00Z", kind: "profit_payout" }
  ];
  const timeline = buildCashTimeline(rows);
  assert.equal(timeline[0].after, 0);
  assert.equal(timeline[1].before, 10);
  assert.equal(timeline[1].after, -2);
  assert.equal(rows[0].id, "2");
  assert.equal(moneySum([{ amount: .1 }, { amount: .2 }], "amount"), .3);
});

test("order reports use order_date and never silently substitute creation time", () => {
  assert.equal(orderDateInRange({ order_date: "2026-11-27", created_at: "2026-12-17" }, "2026-11-01", "2026-11-30"), true);
  assert.equal(orderDateInRange({ order_date: "2026-10-31", created_at: "2026-11-17" }, "2026-11-01", "2026-11-30"), false);
  assert.equal(orderDateInRange({ created_at: "2026-11-17" }, "2026-11-01", "2026-11-30"), false);
});

test("profitability is agreed-price based; costs and personal deductions are not double counted", () => {
  const saved = { order_id: "order", mira_profit: -46.2 };
  const [row] = buildOrderProfitability([{ id: "order", spent_amount: 20, postal_fee: 5, misc_deduction: 3, marketing_fee: 2 }],
    [{ order_id: "order", price: 200, paid_price: 100, received_amount: 30, remitted_amount: 0 }], [saved]);
  assert.equal(row.net, 70);
  assert.equal(row.costs, 30);
  assert.equal(row.spending, 20);
  assert.equal(row.accrual, saved);
  assert.equal(row.accrual.mira_profit, -46.2);
  assert.equal(Object.hasOwn(row, "gift_card"), false);
});

test("cash dates use actual transaction timestamps with explicit Hebron calendar boundaries", () => {
  assert.equal(transactionInRange({ created_at: "2026-11-26T22:30:00Z" }, "2026-11-27", "2026-11-27"), true);
  assert.equal(transactionInRange({ created_at: "2026-11-27T23:30:00Z" }, "2026-11-27", "2026-11-27"), false);
});

test("reports retain existing entitlements, exclude undated records explicitly and never date-filter a current snapshot", () => {
  const data = { snapshotAt: "2026-12-17T10:00:00Z", orders: [{ id: "o", order_date: "2026-11-27" }],
    accruals: [{ order_id: "o", mira_profit: -46.2 }, { order_id: "deleted", mira_profit: 100 }],
    balances: [{ party: "mira", earned: 53.8, paid: 20, balance: 33.8 }], positions: [
      { customer_name: "زبونة", orderName: "طلبية", picked_up: false, agreed: 100, received: 30, remitted: 0, debt: 70, awaiting: 30 }],
    timeline: [{ created_at: "2026-11-26T22:30:00Z", amount: -10, before: 100, after: 90, kind: "expense" }] };
  const snapshot = buildFinanceReport(data, "outstanding", "2000-01-01", "2000-01-02");
  assert.equal(snapshot.from, null);
  assert.equal(snapshot.to, null);
  assert.equal(snapshot.sheets[0].rows[0].at(-1), 70);
  assert.equal(snapshot.sheets[1].rows[0].at(-1), 30);
  assert.equal(snapshot.sheets[2].rows[0].at(-1), 33.8);
  const profit = buildFinanceReport(data, "profits", "2026-11-01", "2026-11-30");
  assert.equal(profit.undatedRecords, 1);
  assert.equal(profit.sheets[0].rows[0][4], -46.2);
  const cash = buildFinanceReport(data, "cash", "2026-11-27", "2026-11-27");
  assert.equal(cash.sheets[0].rows[0][6], 100);
  assert.throws(() => buildFinanceReport(data, "cash", "2026-12-17", "2026-11-01"));
});

test("Excel and Arabic-font PDF exports are genuine files with exact signed numeric values", async () => {
  const report = { type: "outstanding", title: "ديون الزبائن", snapshotAt: "2026-12-17T10:00:00Z", dateBasis: "لقطة حالية", undatedRecords: 0,
    sheets: [{ name: "الأرصدة", columns: ["الزبون", "المبلغ"], rows: [["ميرا", -46.2], ["=literal-not-a-formula", 9.76]] }] };
  const { read, utils } = await import("xlsx");
  const excel = await createExcelReport(report);
  const workbook = read(excel, { type: "array" });
  assert.equal(workbook.Workbook.Views[0].RTL, true);
  assert.equal(workbook.Sheets["الأرصدة"].B2.v, -46.2);
  assert.equal(workbook.Sheets["الأرصدة"].B3.v, 9.76);
  assert.equal(workbook.Sheets["الأرصدة"].A3.t, "s");
  assert.equal(workbook.Sheets["الأرصدة"].A3.f, undefined);
  assert.deepEqual(utils.sheet_to_json(workbook.Sheets["الأرصدة"], { header: 1 })[1], ["ميرا", -46.2]);
  const font = await readFile(new URL("../src/assets/Amiri-Regular.ttf", import.meta.url));
  const pdf = Buffer.from(await createPdfReport(report, font));
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert(pdf.includes(Buffer.from("/FontFile2")), "Arabic font must be embedded");
  assert(pdf.includes(Buffer.from("/Identity-H")), "PDF must retain Unicode font encoding");
});

test("read-only live verification runs as one consistent snapshot without altering financial records", async (t) => {
  const { db } = await paymentDatabase();
  t.after(() => db.close());
  for (const name of ["20261025040000_add_order_misc_deduction.sql", "20261104000000_apply_full_party_profit_deductions.sql",
    "20261106000000_location_readiness_and_pickup_actor.sql", "20261106010000_home_recipients_and_cash_log_views.sql",
    "20261109000000_add_full_pickup_confirmation.sql", "20261109020000_defer_home_cash_until_collection.sql"]) await db.exec(await sqlFile(name));
  const before = (await db.query("select coalesce(sum(amount),0) balance, count(*) count from public.home_cash_transactions")).rows;
  await db.exec(`create schema if not exists supabase_functions;
    create function supabase_functions.http_request() returns trigger language plpgsql as $$ begin return new; end $$;
    create trigger test_webhook after insert on public.purchases for each row
      execute function supabase_functions.http_request('secret-test-token');`);
  const sql = await readFile(new URL("../supabase/maintenance/finance-workspace-readonly-verification.sql", import.meta.url), "utf8");
  const results = await db.exec(sql);
  const report = results.find((result) => result.rows[0]?.finance_verification)?.rows[0].finance_verification;
  assert(report);
  assert.equal(report.profit_balances_from_records.length, 3);
  assert(report.functions.some((fn) => fn.signature.includes("home_cash_receipt_source")));
  assert.equal(report.role_mappings.length, 7);
  assert.equal(JSON.stringify(report).includes("secret-test-token"), false);
  assert.equal(report.cash_transactions.length, Number(before[0].count));
  const after = (await db.query("select coalesce(sum(amount),0) balance, count(*) count from public.home_cash_transactions")).rows;
  assert.deepEqual(after, before);
  assert.equal(sql.includes("supabase_functions.http_request("), false);
});
