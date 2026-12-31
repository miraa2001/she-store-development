import { orderDateInRange, transactionInRange } from "./financeWorkspaceModel.mjs";

export const REPORT_TYPES = [
  { value: "orders", label: "ربحية الطلبيات" }, { value: "profits", label: "أرباح الطلبيات" },
  { value: "cash", label: "حركات مصاري البيت" }, { value: "expenses", label: "المصاريف" },
  { value: "outstanding", label: "الأرصدة المستحقة الحالية" }
];
const party = (value) => ({ home: "البيت", rahaf: "رهف", mira: "ميرا" })[value] || value;

export function buildFinanceReport(data, type, from = "", to = "") {
  if (!REPORT_TYPES.some((report) => report.value === type)) throw new Error("تقرير غير معروف");
  if (from && to && from > to) throw new Error("تاريخ البداية يجب أن يسبق تاريخ النهاية.");
  const snapshot = type === "outstanding";
  const cash = type === "cash" || type === "expenses";
  const report = { type, title: REPORT_TYPES.find((item) => item.value === type).label,
    snapshotAt: data.snapshotAt, dateBasis: snapshot ? "لقطة حالية" : cash ? "وقت العملية · Asia/Hebron" : "تاريخ الطلب",
    from: snapshot ? null : from, to: snapshot ? null : to, sheets: [] };
  if (type === "orders") {
    report.sheets.push({ name: "الطلبيات", columns: ["الطلبية", "تاريخ الطلب", "قيمة المشتريات", "المصروف", "رسوم البريد", "خربشات", "التسويق", "صافي الربح"],
      rows: data.orders.filter((row) => orderDateInRange(row, from, to)).map((row) => [row.order_name, row.order_date, row.sales, row.spending, row.postal, row.misc, row.marketing, row.net]) });
  } else if (type === "profits") {
    const orders = new Map(data.orders.filter((row) => orderDateInRange(row, from, to)).map((row) => [row.id, row]));
    report.sheets.push({ name: "الأرباح", columns: ["الطلبية", "تاريخ الطلب", "البيت", "رهف", "ميرا", "مخصومات البيت", "مخصومات رهف", "مخصومات ميرا"],
      rows: data.accruals.filter((row) => orders.has(row.order_id)).map((row) => [row.order_name, orders.get(row.order_id).order_date,
        Number(row.home_profit), Number(row.rahaf_profit), Number(row.mira_profit), Number(row.home_deduction), Number(row.rahaf_deduction), Number(row.mira_deduction)]) });
  } else if (cash) {
    report.sheets.push({ name: "الحركات", columns: ["مرجع العملية", "وقت العملية (UTC)", "النوع", "المصدر", "الزبون", "الطلبية", "المبلغ قبل العملية", "العملية", "المبلغ بعد العملية", "ملاحظة"],
      rows: data.timeline.filter((row) => transactionInRange(row, from, to) && (type !== "expenses" || ["expense", "expense_reversal"].includes(row.kind)))
        .map((row) => [row.id, row.created_at, row.kind, row.source || "", row.customer_name || "", row.order_name || "", row.before, Number(row.amount), row.after, row.note || ""]) });
  } else {
    report.sheets.push({ name: "ديون الزبائن", columns: ["الزبون", "الطلبية", "نقطة الاستلام", "المتفق عليه", "دفع الزبون", "الدين"],
      rows: data.positions.filter((row) => row.debt > 0).map((row) => [row.customer_name, row.orderName, row.pickup_point || "", row.agreed, row.received, row.debt]) });
    report.sheets.push({ name: "بانتظار التحصيل", columns: ["الزبون", "الطلبية", "نقطة الاستلام", "دفع الزبون", "المحصّل للبيت", "بانتظار التحصيل"],
      rows: data.positions.filter((row) => row.awaiting > 0).map((row) => [row.customer_name, row.orderName, row.pickup_point || "", row.received, row.remitted, row.awaiting]) });
    report.sheets.push({ name: "استحقاقات الأرباح", columns: ["الطرف", "إجمالي الأرباح", "تم تسليمه", "المتبقي"],
      rows: data.balances.map((row) => [party(row.party), Number(row.earned), Number(row.paid), Number(row.balance)]) });
  }
  report.undatedRecords = cash || snapshot ? 0 : type === "profits"
    ? data.accruals.filter((row) => !data.orders.find((order) => order.id === row.order_id)?.order_date).length
    : data.orders.filter((row) => !row.order_date).length;
  return report;
}
