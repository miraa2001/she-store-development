// All arithmetic is in integer agorot; a missing ledger value is not a zero balance.
export function cents(value) {
  if (value === null || value === undefined || value === "") throw new Error("Missing financial amount");
  const amount = Number(value);
  if (!Number.isFinite(amount) || !Number.isSafeInteger(Math.round(amount * 100))) throw new Error("Invalid financial amount");
  return Math.round(amount * 100);
}

export const moneySum = (rows, field) => rows.reduce((sum, row) => sum + cents(row[field]), 0) / 100;

export function paymentPosition(row) {
  const agreed = cents(row.paid_price ?? row.price);
  const received = cents(row.received_amount);
  const remitted = cents(row.remitted_amount);
  return { agreed: agreed / 100, received: received / 100, remitted: remitted / 100,
    debt: Math.max(0, agreed - received) / 100,
    awaiting: Math.max(0, received - remitted) / 100 };
}

export function buildPaymentPositions(purchases, instantPickups, orders) {
  const orderMap = new Map(orders.map((order) => [order.id, order]));
  return [...purchases.map((row) => ({ ...row, instant: false })),
    ...instantPickups.map((row) => ({ ...row, instant: true }))].map((row) => ({
    ...row, ...paymentPosition(row),
    key: `${row.instant ? "instant" : "purchase"}:${row.id}`,
    orderName: row.instant ? "استلام فوري" : orderMap.get(row.order_id)?.order_name || "غير معيّن",
    orderDate: row.instant ? null : orderMap.get(row.order_id)?.order_date || null
  }));
}

export function summarizeLocations(positions) {
  const groups = new Map();
  for (const row of positions) {
    const location = row.pickup_point || "غير محدد";
    if (!groups.has(location)) groups.set(location, { location, rows: [], debtCents: 0, awaitingCents: 0 });
    const group = groups.get(location);
    group.rows.push(row);
    group.debtCents += cents(row.debt);
    group.awaitingCents += cents(row.awaiting);
  }
  return [...groups.values()].map(({ debtCents, awaitingCents, ...group }) => ({
    ...group, debt: debtCents / 100, awaiting: awaitingCents / 100
  }));
}

export function orderDateInRange(order, from, to) {
  // No creation-date fallback: missing actual dates cannot be reconstructed.
  const date = order.order_date;
  return !!date && (!from || date >= from) && (!to || date <= to);
}

export function transactionDateKey(timestamp) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(timestamp));
  const field = (type) => parts.find((part) => part.type === type).value;
  return `${field("year")}-${field("month")}-${field("day")}`;
}

export function transactionInRange(row, from, to) {
  const date = transactionDateKey(row.created_at);
  return (!from || date >= from) && (!to || date <= to);
}

export function buildCashTimeline(transactions) {
  const sorted = [...transactions].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  let balance = 0;
  return sorted.map((row) => {
    const before = balance;
    balance += cents(row.amount);
    return { ...row, before: before / 100, after: balance / 100 };
  }).reverse();
}

export function buildOrderProfitability(orders, purchases, accruals) {
  const sales = new Map();
  for (const purchase of purchases) {
    if (!purchase.order_id) continue;
    sales.set(purchase.order_id, (sales.get(purchase.order_id) || 0) + cents(purchase.paid_price ?? purchase.price));
  }
  const saved = new Map(accruals.map((row) => [row.order_id, row]));
  return orders.map((order) => {
    const value = sales.get(order.id) || 0;
    const spending = cents(order.spent_amount ?? 0);
    const postal = cents(order.postal_fee ?? 0);
    const misc = cents(order.misc_deduction ?? 0);
    const marketing = cents(order.marketing_fee ?? 0);
    const cost = spending + postal + misc + marketing;
    return { ...order, sales: value / 100, spending: spending / 100, postal: postal / 100,
      misc: misc / 100, marketing: marketing / 100, costs: cost / 100,
      net: (value - cost) / 100, distributable: Math.max(0, value - cost) / 100,
      margin: value ? ((value - cost) / value) * 100 : null, accrual: saved.get(order.id) || null };
  }).sort((a, b) => (b.order_date || "").localeCompare(a.order_date || "") || a.id.localeCompare(b.id));
}
