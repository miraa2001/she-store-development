import { sb } from "./supabaseClient";
import { buildCashTimeline, buildOrderProfitability, buildPaymentPositions, cents, moneySum } from "./financeWorkspaceModel.mjs";

export async function readFinanceTable(client, table, columns = "*", key = "id") {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from(table).select(columns)
      .order(key, { ascending: true }).range(offset, offset + 499);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error(`لم يتم تأكيد قراءة ${table}`);
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

// Deliberately read-only until the live-schema and balance reconciliation gate passes.
export async function fetchFinanceWorkspace(client = sb) {
  const [orders, purchases, instant, cash, accruals, payouts, payments, events, balanceResult, cashResult] = await Promise.all([
    readFinanceTable(client, "orders"),
    readFinanceTable(client, "purchases", "id,order_id,customer_name,price,paid_price,pickup_point,picked_up,picked_up_at,collected,received_amount,remitted_amount"),
    readFinanceTable(client, "instant_pickups"),
    readFinanceTable(client, "home_cash_transactions"),
    readFinanceTable(client, "order_profit_accruals", "*", "order_id"),
    readFinanceTable(client, "profit_payouts"),
    readFinanceTable(client, "purchase_payments"),
    readFinanceTable(client,"finance_events"),
    client.rpc("get_profit_balances"),
    client.rpc("get_home_cash_summary")
  ]);
  if (balanceResult.error) throw balanceResult.error;
  if (cashResult.error) throw cashResult.error;
  if (!cashResult.data) throw new Error("تعذر تأكيد تتبع مصاري البيت.");
  const [members, personal] = await Promise.all([client.rpc("household_balances"),readFinanceTable(client,"personal_settlements")]);
  if(members.error) throw members.error;
  const recordedCash = cents(cashResult.data.balance) / 100;
  if (recordedCash !== moneySum(cash, "amount")) throw new Error("تغيّرت سجلات مصاري البيت أثناء القراءة. أعيدي التحديث لتأكيد الأرصدة.");
  if (!Array.isArray(balanceResult.data) || balanceResult.data.length !== 3) throw new Error("تعذر تأكيد أرصدة الأرباح.");
  const parties = new Set(balanceResult.data.map((row) => row.party));
  if (!["home", "rahaf", "mira"].every((party) => parties.has(party))) throw new Error("تعذر تأكيد أطراف الأرباح.");
  for (const row of balanceResult.data) for (const field of ["earned", "paid", "balance"]) cents(row[field]);
  for (const row of accruals) for (const party of parties) {
    cents(row[`${party}_profit`]); cents(row[`${party}_deduction`]);
  }
  const positions = buildPaymentPositions(purchases, instant, orders);
  return { members:members.data,personal,events, orders: buildOrderProfitability(orders, purchases, accruals), positions,
    timeline: buildCashTimeline(cash).map(row => {
      if (row.kind !== "profit_payout") return row;
      const payout = payouts.find(item => item.cash_transaction_id === row.id);
      return payout?.note ? {...row,note:[row.note,payout.note].filter(Boolean).join(" · ")} : row;
    }), payments, payouts, accruals,
    balances: balanceResult.data, snapshotAt: new Date().toISOString(),
    cash: recordedCash, debt: moneySum(positions, "debt"),
    awaiting: moneySum(positions, "awaiting"), entitlement: moneySum(balanceResult.data, "balance") };
}
