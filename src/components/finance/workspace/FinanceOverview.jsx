import { previewRoute, hashSearch } from "../../../lib/previewRoute";
import { useId } from "react";
import { Wallet, HandCoins, Users, ChevronLeft, Plus, List } from "lucide-react";
import { PROFIT_PARTIES } from "../../../lib/profits";
import { formatDateTime } from "../../../lib/dateFormat";
import { Money, FinancialTimeline, OrderProfitability } from "./FinanceViews";

function CashHistory({ timeline }) {
  const gradient = useId();
  // The ledger is newest first. Plot only recorded post-transaction values.
  const events = timeline.filter(row => Number(row.amount) !== 0 && row.after != null).reverse();
  if (!events.length) return <p>لا توجد حركات نقدية</p>;
  const balances = events.map(row => Number(row.after));
  const low = Math.min(...balances);
  const range = Math.max(...balances) - low;
  const points = balances.map((value,index) => [
    balances.length === 1 ? 250 : 500 - 500 * index / (balances.length-1),
    range ? 94 - 86 * (value-low) / range : 50
  ]);
  const description = "رصيد الصندوق بعد الحركات النقدية من " + formatDateTime(events[0].created_at) + " إلى " + formatDateTime(events.at(-1).created_at);
  return <svg className="m5-chart" role="img" aria-label={description} viewBox="0 0 500 100" preserveAspectRatio="none">
    <title>{description}</title>
    <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stopColor="#fbcfea" stopOpacity=".5"/><stop offset="1" stopColor="#fbcfea" stopOpacity="0"/>
    </linearGradient></defs>
    {points.length>1 && <>
      <polygon points={"500,100 "+points.join(" ")+" 0,100"} fill={"url(#"+gradient+")"}/>
      <polyline points={points.join(" ")} stroke="#f7d0ed" strokeLinejoin="round" strokeWidth="3" fill="none"/>
    </>}
    {points.map(([x,y],i)=><circle key={events[i].id} cx={x} cy={y} r={points.length===1?5:3} fill="#ffe2f6">
      <title>{formatDateTime(events[i].created_at)} · {balances[i]} ₪</title>
    </circle>)}
  </svg>;
}

export default function FinanceOverview({ openAction, data, changeTab, openParty }) {
  return <>
    <div className="m5-bento">
      <section className="fw-cash-module">
        <div className="fw-section-heading"><span><Wallet size={20}/>مصاري البيت</span><span className="fw-status-dot">الرصيد الحالي</span></div>
        <Money value={data.cash}/>
        <small>رصيد الصندوق بعد آخر حركة</small>
        <CashHistory timeline={data.timeline}/>
        <div className="fw-cash-footer">
          <a href={previewRoute("#/finance?tab=cash",hashSearch())} onClick={e=>{e.preventDefault();openAction("expense")}}><Plus/>تسجيل مصروف</a>
          <button onClick={()=>changeTab("timeline")}><List/>عرض السجل</button>
        </div>
      </section>
      <div className="m5-stack">
        <button className="fw-metric" onClick={()=>changeTab("collections")}>
          <HandCoins/><span>بانتظار التحصيل</span><Money value={data.awaiting}/>
          <small>دفعها الزبائن ولم تصل للبيت</small><ChevronLeft/>
        </button>
        <div className="fw-metric">
          <Users/><span>ديون الزبائن</span><Money value={data.debt}/>
          <small>تشمل المشتريات قبل الاستلام</small>
        </div>
      </div>
    </div>
    <div className="m5-pair">
      <section className="fw-section">
        <div className="fw-section-heading"><h2>الأرباح المتراكمة</h2><button onClick={()=>changeTab("profits")}>التفاصيل</button></div>
        {PROFIT_PARTIES.map(({value,label})=>{
          const balance=value==="home" && data.members?.length
            ? {balance:data.members.reduce((sum,m)=>sum+Math.round(Number(m.balance)*100),0)/100}
            : data.balances.find(row=>row.party===value);
          return <button className="m5-party" key={value} onClick={()=>openParty(value)}>
            <span className={"fw-avatar fw-avatar-"+value}>{label[0]}</span>
            <strong>{label}</strong><Money value={balance.balance}/><ChevronLeft/>
          </button>
        })}
        <div className="m5-total">إجمالي الاستحقاقات <Money value={data.entitlement}/></div>
        <small>بعد المخصومات والتسليم، وليست رصيد الصندوق.</small>
      </section>
      <FinancialTimeline data={data} preview compact/>
    </div>
    <OrderProfitability orders={data.orders} openAction={openAction} compact preview/>
  </>
}
