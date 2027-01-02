import { previewRoute, hashSearch } from "../../../lib/previewRoute";
import {FinancialAction,Receipt} from "./FinancialEvent";
import { Shares } from "./FinanceActions";
import { getOrderProfitFields } from "../../../lib/orders";
import { useState } from "react";
import { ArrowDownLeft, ArrowUpLeft, Banknote, ChevronLeft, FileDown, LoaderCircle, Wallet } from "lucide-react";
import { PROFIT_PARTIES, HOME_PROFIT_RECIPIENTS } from "../../../lib/profits";
import { formatDateTime, formatDMY } from "../../../lib/dateFormat";
import { moneySum, summarizeLocations, transactionInRange } from "../../../lib/financeWorkspaceModel.mjs";
import { buildFinanceReport, REPORT_TYPES } from "../../../lib/financeReports.mjs";

const formatter = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const Money = ({ value, signed = false }) => <span className={`fw-money ${Number(value) < 0 ? "fw-negative" : ""}`} dir="ltr">{signed && Number(value) > 0 ? "+" : ""}{formatter.format(Number(value))}<small> ₪</small></span>;
const Empty = ({ children = "لا توجد سجلات" }) => <p className="fw-empty">{children}</p>;
const partyName = (value) => PROFIT_PARTIES.find((party) => party.value === value)?.label || value;
const kinds = { tracking_started: "بدء التتبع", receipt: "تحصيل", receipt_adjustment: "تعديل تحصيل", expense: "مصروف", expense_reversal: "عكس مصروف", profit_payout: "حركة أرباح", family_loan:"دين عائلي", family_return:"تسديد دين", family_reverse:"عكس حركة دين" };

export function ProfitProfiles({ refresh, openAction, data, selected, onSelect, preview = false }) {
  const members=data.members||[];
  const home=data.balances.find(b=>b.party==="home");
  const combined=Object.fromEntries(["earned","paid","balance"].map(k=>[k,moneySum(members,k)]));
  const historical=Object.fromEntries(["earned","paid","balance"].map(k=>[k,Math.round((Number(home[k])-combined[k])*100)/100]));
  const member=members.find(b=>b.party===selected);
  const legacy=selected==="legacy";
  const owner=member||legacy?"home":selected;
  const balance=legacy?historical:member||(selected!=="home"&&data.balances.find(b=>b.party===selected));
  const rows=data.accruals.filter(r=>owner!=="home"||(legacy?!r.household_accounts:r.household_accounts?.[selected]))
    .map(r=>member?{...r,home_profit:r.household_accounts[selected].profit,home_deduction:r.household_accounts[selected].deduction}:r);
  const history=(data.personal||[]).filter(r=>r.beneficiary===selected);
  const label=legacy?"البيت السابق":HOME_PROFIT_RECIPIENTS.find(p=>p.value===selected)?.label||partyName(selected);
  const payouts = data.payouts.filter((row) => row.party===owner && (owner!=="home" || (legacy?!row.individual_period:row.individual_period&&row.home_recipient===selected))).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const deductions = balance ? moneySum(rows, `${owner}_deduction`) : 0;
  return <>
    <div className="fw-profiles">{PROFIT_PARTIES.map((party) => {
      const row = party.value==="home"?combined:data.balances.find((item) => item.party === party.value);
      return <button key={party.value} className={`fw-profile ${selected === party.value ? "selected" : ""}`} onClick={() => onSelect(party.value)} aria-pressed={selected === party.value}>
        <span className="fw-profile-name"><span className={`fw-avatar fw-avatar-${party.value}`}>{party.label.slice(0, 1)}</span>{party.label}<ChevronLeft size={18} /></span>
        <span className="fw-muted">الأرباح المتبقية</span><Money value={row.balance} />
        <span className="fw-profile-footer"><span>إجمالي الأرباح <Money value={row.earned} /></span><span>تم تسليمه <Money value={row.paid} /></span></span>
        {preview && <span className="m5-person-action">عرض الملف المالي <ChevronLeft size={16}/></span>}
      </button>;
    })}</div>
    {(selected==="home"||legacy||member)&&<div className="personal-members">
      {HOME_PROFIT_RECIPIENTS.map(({value,label})=><button key={value} aria-pressed={value===selected} onClick={()=>onSelect(value)}>{label} <Money value={members.find(b=>b.party===value)?.balance??0}/></button>)}
      <button className="small-history" onClick={()=>onSelect(legacy?"home":"legacy")}>{legacy?"رجوع":"البيت السابق"}</button>
    </div>}
    {balance ? <section className="fw-section">
      <div className="fw-section-heading"><h2>الملف المالي · {label}</h2>{!legacy&&<a className="fw-command" href={previewRoute("#/finance?tab=profits",hashSearch())} onClick={e=>{if(preview){e.preventDefault();openAction("payout",{party:owner,homeRecipient:member?.party});}}}><Banknote size={17} />تسليم أرباح</a>}</div>
      <dl className="fw-profile-stats"><div><dt>الأرباح قبل المخصومات</dt><dd><Money value={(Math.round(Number(balance.earned) * 100) + Math.round(deductions * 100)) / 100} /></dd></div><div><dt>المخصومات</dt><dd><Money value={deductions} /></dd></div><div><dt>تم تسليمه</dt><dd><Money value={balance.paid} /></dd></div><div><dt>المتبقي</dt><dd><Money value={balance.balance} /></dd></div></dl>
      {!!history.length&&<details><summary>المشتريات الشخصية ({history.length})</summary>{history.map(h=><p key={h.id}>{formatDateTime(h.created_at)} · {data.orders.find(o=>o.id===h.order_id)?.order_name} · أرباح <Money value={h.profit}/> · نقدي <Money value={h.cash}/> · بنك <Money value={h.bank}/></p>)}</details>}
      <h3>سجل التسليم</h3><div className="fw-table-scroll"><table><thead><tr><th>التاريخ</th><th>المستلم</th><th>المبلغ</th><th>من مصاري البيت</th><th>ملاحظة</th><th>التراجع</th></tr></thead><tbody>{payouts.map((row) => <tr key={row.id}><td>{formatDateTime(row.created_at)}</td><th scope="row">{HOME_PROFIT_RECIPIENTS.find((person) => person.value === row.home_recipient)?.label || partyName(row.party)}</th><td><Money value={row.amount} /></td><td>{row.deduct_home_cash ? "نعم" : "لا"}</td><td>{row.note || "غير مسجّلة"}</td><td>{data.events?.some(e=>e.kind==="payout"&&e.target_id===row.id)?"تم العكس":!row.individual_period?"سابق":refresh&&<FinancialAction kind="payout" refresh={refresh} id={row.id} amount={row.deduct_home_cash?Number(row.amount):0} entitlement={Number(row.amount)}/>}</td></tr>)}</tbody></table>{!payouts.length ? <Empty /> : null}</div>
      <h3>أرباح الطلبيات</h3><div className="fw-table-scroll"><table><thead><tr><th>الطلبية</th><th>الحصة بعد المخصومات</th><th>المخصومات</th></tr></thead><tbody>
        {rows.filter(r=>Number(r.distributable_profit)>0).sort((a,b)=>data.orders.findIndex(o=>o.id===a.order_id)-data.orders.findIndex(o=>o.id===b.order_id)).map(row=><tr key={row.order_id}><th>{row.order_name}</th><td><Money value={row[owner+"_profit"]}/></td><td><Money value={row[owner+"_deduction"]}/></td></tr>)}
      </tbody></table></div>
    </section> : null}
  </>;
}

export function OrderProfitability({ openAction, orders, compact = false, preview = false }) {
  const [search, setSearch] = useState("");
  const visible = orders.filter((order) => (order.order_name || "").toLowerCase().includes(search.trim().toLowerCase()));
  const category = (order) => order.order_type === "iherb" ? "iHerb · سابق" : ({ normal: "شحن سريع", electronics: "الكترونيات", makeup: "ميكب" }[order.shein_type] || "غير محدد");
  return <section className="fw-section">
    <div className="fw-section-heading"><h2>ربحية الطلبيات</h2>{!compact ? <input aria-label="بحث في الطلبيات" type="search" value={search} placeholder="بحث عن طلبية" onChange={(event) => setSearch(event.target.value)} /> : <a href={previewRoute("#/finance?view=orders",hashSearch())}>كل الطلبيات<ChevronLeft size={16} /></a>}</div>
    <div className="fw-order-head" aria-hidden="true"><span>الطلبية / تاريخ الطلب</span><span>قيمة المشتريات</span><span>التكاليف</span><span>صافي الربح</span></div>
    {(compact ? visible.slice(0, 4) : visible).map((order) => <details key={order.id} className="fw-order">
      <summary><span className="fw-order-name"><strong>{order.order_name}</strong><small>{category(order)} · {order.order_date ? formatDMY(order.order_date) : "تاريخ الطلب غير مسجّل"}</small></span><span><span className="fw-mobile-label">قيمة المشتريات</span><Money value={order.sales} /></span><span><span className="fw-mobile-label">التكاليف</span><Money value={order.costs} /></span><span className="fw-order-net"><span className="fw-mobile-label">صافي الربح</span><Money value={order.net} /><ChevronLeft size={16} /></span></summary>
      <div className="fw-order-detail"><dl className="fw-breakdown">
        {[["المصروف المسجّل (سابق)", order.spending], ["رسوم البريد", order.postal], ["خربشات", order.misc], ["التسويق", order.marketing]].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd><Money value={amount} /></dd></div>)}
        <div><dt>الربح للتوزيع</dt><dd><Money value={order.distributable} /></dd></div><div><dt>هامش الربح</dt><dd dir="ltr">{order.margin === null ? "غير متاح" : `${order.margin.toFixed(2)}%`}</dd></div>
        <div><dt>جيفت كارد / مصروف إضافي</dt><dd>غير مفصّل في السجل الحالي</dd></div><div><dt>مصدر التمويل</dt><dd>غير مسجّل</dd></div>
      </dl><div className="fw-order-visual"><div className="fw-value-bar" role="img" aria-label={`التكاليف ${order.costs}، الربح ${order.net}`}><span style={{ flex: Math.max(0, order.costs) }} /><span style={{ flex: Math.max(0, order.net) }} /></div><div className="fw-legend"><span>التكاليف</span><span>صافي الربح</span></div>
        {openAction ? <>
          <Shares order={order} fields={getOrderProfitFields(order)}/>
          <div className="fa-tools"><button onClick={()=>openAction("stageCosts",{order})}>تعديل التكاليف</button>
          <button onClick={()=>openAction("settings",{order})}>توزيع الأرباح</button></div>
        </> : <div className="fw-share-list">{PROFIT_PARTIES.map((party) => <div key={party.value}><span>{party.label}</span>{order.accrual ? <Money value={order.accrual[`${party.value}_profit`]} /> : <span>لا يوجد استحقاق مسجّل</span>}</div>)}</div>}
      </div></div>
    </details>)}{!visible.length ? <Empty /> : null}
  </section>;
}

export function PaymentWorkspace({ data, mode }) {
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const field = mode === "debt" ? "debt" : "awaiting";
  const candidates = data.positions.filter((row) => row[field] > 0);
  const groups = summarizeLocations(candidates);
  const filtered = candidates.filter((row) => (!location || row.pickup_point === location) && `${row.customer_name} ${row.orderName}`.includes(search.trim()));
  return <section className="fw-section">
    <div className="fw-section-heading"><h2>{mode === "debt" ? "الديون" : "بانتظار التحصيل"}</h2><span className="fw-muted">لقطة حالية · {formatDateTime(data.snapshotAt)}</span></div>
    <div className="fw-location-filters" aria-label="نقطة الاستلام"><button aria-pressed={!location} onClick={() => setLocation("")}>الكل<Money value={moneySum(candidates, field)} /></button>{groups.map((group) => <button key={group.location} aria-pressed={location === group.location} onClick={() => setLocation(group.location)}>{group.location}<Money value={group[field]} /></button>)}</div>
    <div className="fw-section-heading"><input type="search" aria-label="بحث باسم الزبون أو الطلبية" placeholder="اسم الزبون أو الطلبية" value={search} onChange={(event) => setSearch(event.target.value)} />{mode !== "debt" ? <a href={previewRoute("#/pickup-dashboard",hashSearch())} className="fw-command"><Wallet size={17} />تحصيل المبالغ</a> : null}</div>
    {filtered.map((row) => {
      const payments = data.payments.filter((payment) => row.instant ? payment.instant_pickup_id === row.id : payment.purchase_id === row.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return <details className="fw-payment" key={row.key}><summary><span><strong>{row.customer_name}</strong><small>{row.orderName}</small></span><span>{row.picked_up ? "تم الاستلام" : "لم يتم الاستلام"}</span><span><small>{mode === "debt" ? "المتبقي على الزبون" : "المبلغ للتحصيل"}</small><Money value={row[field]} /></span><ChevronLeft size={17} /></summary>
        <div className="fw-payment-detail"><dl className="fw-profile-stats"><div><dt>السعر المتفق عليه</dt><dd><Money value={row.agreed} /></dd></div><div><dt>دفع الزبون</dt><dd><Money value={row.received} /></dd></div><div><dt>المحصّل للبيت</dt><dd><Money value={row.remitted} /></dd></div><div><dt>وقت الاستلام</dt><dd>{row.picked_up_at ? formatDateTime(row.picked_up_at) : "غير مسجّل"}</dd></div></dl>
        <div className="fw-table-scroll"><table><thead><tr><th>تاريخ الدفعة</th><th>المبلغ</th><th>التحصيل</th><th>الحالة</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{formatDateTime(payment.created_at)}</td><td><Money value={payment.amount} /></td><td>{payment.remitted_at ? formatDateTime(payment.remitted_at) : "لم يُحصّل"}</td><td>{payment.cancelled_at ? "ملغاة" : "مسجّلة"}</td></tr>)}</tbody></table></div>{!payments.length ? <Empty>لا توجد تفاصيل دفعات مسجّلة</Empty> : null}</div>
      </details>;
    })}{!filtered.length ? <Empty /> : null}
  </section>;
}

export function FinancialTimeline({ refresh, receiptsOnly=false, openAction, data, compact = false, preview = false }) {
  const [kind, setKind] = useState("");
  const [term, setTerm] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [past,setPast]=useState(false);
  const events=data.events || [];
  const activation=events.find(e=>e.kind==="activation");
  const inPeriod=row=>!activation || (Date.parse(row.created_at)<Date.parse(activation.created_at))===past;
  const receipts=events.filter(e=>e.kind==="collection");
  const links=new Set(receipts.flatMap(e=>e.details.map(l=>l.cash).filter(Boolean)));
  const combined=[...data.timeline.filter(r=>!links.has(r.id)),...receipts.map(e=>({...e,kind:"receipt",batch:true,note:e.details.map(l=>[l.customer,l.order_name,l.location].join(" ")).join(" ")}))];
  const rows = combined.sort((a,b)=>b.created_at.localeCompare(a.created_at)).filter((row) => inPeriod(row) && (!receiptsOnly||row.batch) && (!kind || row.kind === kind) && transactionInRange(row, from, to)
    && (!term || [row.customer_name, row.order_name, row.note, row.actor_email, kinds[row.kind]].some(value=>value?.includes(term.trim()))));
  const visible = compact ? rows.slice(0, preview ? 3 : 4) : rows;
  let previousDate = "";
  return <section className="fw-section"><div className="fw-section-heading"><h2>{compact ? "آخر الحركات" : receiptsOnly?"إيصالات التحصيل":past?"السجل السابق":"السجل المالي"}</h2>{compact ? <a href={previewRoute("#/finance?view=timeline",hashSearch())}>كل الحركات<ChevronLeft size={16} /></a> : null}</div>
    {!compact && <div className="fa-tools">{activation?<button className="small-history" onClick={()=>setPast(!past)}>{past?"السجل المالي":"السجل السابق"}</button>:!receiptsOnly&&refresh&&<FinancialAction kind="activation" refresh={refresh}/>}</div>}
    {!compact && !receiptsOnly && events.filter(e=>e.target_id&&inPeriod(e)).map(e=><details key={e.id}><summary>{e.reason} · {formatDateTime(e.created_at)} · <Money value={e.amount} signed/></summary>
      <p>{e.actor_email} · قبل {e.cash_before} ₪ · بعد {e.cash_after} ₪ · {e.target_id}</p></details>)}
    {!compact ? <div className="fw-filters">{preview && <label>بحث في السجل<input type="search" placeholder="زبون أو طلبية أو ملاحظة" value={term} onChange={e=>setTerm(e.target.value)}/></label>}<label>نوع العملية<select value={kind} onChange={(event) => setKind(event.target.value)}><option value="">الكل</option>{Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>من<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>إلى<input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></label></div> : null}
    <div className="fw-timeline">{visible.map((row) => {
      if(row.batch)return <Receipt key={row.id} event={row} events={events} refresh={refresh}/>;
      const date = formatDMY(row.created_at);
      const heading = previousDate !== date;
      previousDate = date;
      const amount = Number(row.amount);
      const related = data.payments.filter((payment) => payment.cash_transaction_id === row.id || payment.cancellation_cash_id === row.id);
      return <div key={row.id}>{heading ? <h3 className="fw-day">{date}</h3> : null}<details className="fw-event"><summary>
        <span className={`fw-event-icon ${amount > 0 ? "fw-positive" : amount < 0 ? "fw-negative" : ""}`}>{amount > 0 ? <ArrowDownLeft size={18} /> : <ArrowUpLeft size={18} />}</span><span className="fw-event-description"><strong>{kinds[row.kind] || row.kind}</strong>{preview && <time>{formatDateTime(row.created_at)}</time>}<small>{row.customer_name || row.order_name || row.note || "حركة مالية"}</small></span><span className={amount > 0 ? "fw-positive" : ""}><Money value={amount} signed /></span>{preview && <ChevronLeft size={16} className="m5-chevron"/>}</summary>
        <div className="fw-event-detail">{!preview && <time>{formatDateTime(row.created_at)}</time>}<dl className="fw-profile-stats"><div><dt>المبلغ قبل العملية</dt><dd><Money value={row.before} /></dd></div><div><dt>العملية</dt><dd className={amount > 0 ? "fw-positive" : "fw-negative"}><Money value={amount} signed /></dd></div><div><dt>المبلغ بعد العملية</dt><dd><Money value={row.after} /></dd></div></dl><p>{row.note || "لا توجد ملاحظة"}</p>
        <dl className="fw-breakdown"><div><dt>الزبون</dt><dd>{row.customer_name || "غير مسجّل"}</dd></div><div><dt>الطلبية</dt><dd>{row.order_name || "غير مسجّلة"}</dd></div><div><dt>المصدر</dt><dd>{({home:"البيت",maryamti:"مريمتي / طولكرم غير",nablus:"نابلس",delivery:"توصيل"})[row.source] || row.source || "غير مسجّل"}</dd></div><div><dt>مرجع العملية</dt><dd className="fw-reference">{row.id}</dd></div></dl>
        {refresh && !row.order_id && row.kind==="expense" && !row.is_voided && !data.timeline.some(item=>item.reverses_id===row.id) &&
          <div className="fa-tools">{["expense","correction"].map(k=><FinancialAction key={k} kind={k} amount={-amount} id={row.id} refresh={refresh}/>)}</div>}
        {related.map((payment) => <p key={payment.id}>دفعة <Money value={payment.amount} /> · {formatDateTime(payment.created_at)}{payment.cancelled_at ? " · ملغاة" : ""}</p>)}</div>
      </details></div>;
    })}{!visible.length ? <Empty /> : null}</div>
  </section>;
}

export function FinanceReports({ data }) {
  const [type, setType] = useState("orders");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exporting, setExporting] = useState("");
  const [error, setError] = useState("");
  const isSnapshot = type === "outstanding";
  const invalidRange = !isSnapshot && from && to && from > to;
  const report = invalidRange ? null : buildFinanceReport(data, type, from, to);
  async function download(format) {
    if (!report || exporting) return;
    setExporting(format); setError("");
    try {
      const { downloadFinanceReport } = await import("../../../lib/financeReportExport");
      await downloadFinanceReport(report, format);
    } catch (failure) { setError(failure.message || "تعذر تصدير التقرير."); }
    finally { setExporting(""); }
  }
  return <section className="fw-section"><div className="fw-section-heading"><h2>مركز التقارير</h2><span className="fw-muted">{isSnapshot ? `لقطة حالية · ${formatDateTime(data.snapshotAt)}` : report?.dateBasis}</span></div>
    <div className="fw-filters"><label>التقرير<select value={type} onChange={(event) => setType(event.target.value)}>{REPORT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>{!isSnapshot ? <><label>من<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>إلى<input type="date" min={from} value={to} onChange={(event) => setTo(event.target.value)} /></label></> : null}
      <button className="fw-command" disabled={!report || !!exporting} onClick={() => download("xlsx")}>{exporting === "xlsx" ? <LoaderCircle className="fw-spin" size={17} /> : <FileDown size={17} />}Excel</button>
      <button className="fw-command" disabled={!report || !!exporting} onClick={() => download("pdf")}>{exporting === "pdf" ? <LoaderCircle className="fw-spin" size={17} /> : <FileDown size={17} />}PDF</button>
    </div>
    {invalidRange ? <p role="alert">تاريخ البداية يجب أن يسبق تاريخ النهاية.</p> : null}
    {error ? <p className="fw-error" role="alert">{error}</p> : null}
    {report?.undatedRecords > 0 ? <p className="fw-muted">سجلات بلا تاريخ طلب موثّق، غير مشمولة: {report.undatedRecords}</p> : null}
    {report?.sheets.map((sheet) => <div key={sheet.name}><h3>{sheet.name} · {sheet.rows.length}</h3><div className="fw-table-scroll"><table><thead><tr>{sheet.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{sheet.rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{typeof value === "number" ? <Money value={value} /> : value}</td>)}</tr>)}</tbody></table>{!sheet.rows.length ? <Empty /> : null}</div></div>)}
  </section>;
}
