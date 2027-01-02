import StaffQueue from "./StaffQueue";
import { sb } from "../../lib/supabaseClient";
import { PICKUP_HOME, PICKUP_POINT, PICKUP_DELIVERY } from "../../lib/pickup";
import { previewRoute, hashSearch } from "../../lib/previewRoute";
import { createContext, useContext, useEffect, useState } from "react";
import { Menu, ChevronLeft, LogOut, Package, Wallet, Truck, House, MapPin, Banknote, RefreshCw, Search, List, Columns2, Boxes, CheckCircle, Clock, Receipt } from "lucide-react";
import logo from "../../assets/She Store Logo - Upscaled.png";
import { getRoleLabel, getOrdersNavItems } from "../../lib/navigation";
import { signOutAndRedirect } from "../../lib/session";
import { searchByName } from "../../lib/search";
import { paidAmount, canCollectPayment, collectibleAmount, remainingAmount, agreedAmount } from "../../lib/payments";
import { IconButton, Panel } from "./WorkspaceShell";
import InstantPickupSection from "../pickup/InstantPickupSection";
import PickupTable, { money } from "./PickupTable";

import "./pickup.css";

// Count only data loaded by the active authorized panel.
const LocationSummary = createContext(null);

export function useLocationCounts() {
  return useContext(LocationSummary);
}

export function countWaiting(rows, orders) {
  const allowed = new Set(orders.map(order => String(order.id)));
  return rows.reduce((count, row) =>
    count + (!row.picked_up && allowed.has(String(row.order_id)) ? 1 : 0), 0);
}

export function PickupFrame({ activePage, role, title, tabs=[], current, change, config, embedded, children }) {
  const [menu, setMenu] = useState(false);
  const [counts,setCounts] = useState({});
  useEffect(() => { import("./workspace.css"); }, []);
  if (embedded) return children;
  const links = getOrdersNavItems(role);
  const rail = <aside className={menu?"open":""}>
    <img className="logo" src={logo} alt="She Store"/>
    <label>مساحة العمل</label>
    {links.map(item=>{
      const Icon = item.id==="orders"?Package:item.id==="finance"?Wallet:Truck;
      return <a key={item.id} className={(item.id===activePage || (item.id==="pickup-dashboard" && current))?"active":""} href={previewRoute(item.href, hashSearch())} onClick={()=>setMenu(false)}><Icon/>{item.label}</a>;
    })}
    {role==="rahaf" && <a className={title==="التحصيل"?"active":""} onClick={()=>setMenu(false)} href={previewRoute("#/collections", hashSearch())}><Banknote/>التحصيل</a>}
    <div className="profile flex"><span className="avatar">{getRoleLabel(role)[0]}</span>{getRoleLabel(role)}
      <IconButton icon={LogOut} label="تسجيل الخروج" onClick={()=>signOutAndRedirect()}/></div>
  </aside>;
  return <div className="ss-v2 ss-ops" dir="rtl">
    {menu?<Panel title="القائمة" variant="rail" close={()=>setMenu(false)}>{rail}</Panel>:rail}
    <header className="wrap"><IconButton icon={Menu} label="القائمة" className="mini" onClick={()=>setMenu(true)}/>
      <div className="flex crumb"><span className="dim">شي ستور</span><ChevronLeft/><b>{title}</b></div>
      <HelpLink role={role} />
    </header>
    <div className="wrap"><main>
      <div className="ops-line"><h1>{title}</h1>
        {!!tabs.length && <nav className="ops-locations" aria-label="مواقع الاستلام">{tabs.map(id=>{
          const Icon=id==="home"?House:id==="delivery"?Truck:MapPin;
          return <button key={id} aria-pressed={current===id} onClick={()=>change(id)}><Icon/>{config[id].label}
            {counts[id]!=null && <b title="بانتظار الاستلام · آخر تحديث">{counts[id]}</b>}</button>
        })}</nav>}
      </div><LocationSummary.Provider value={setCounts}>{children}</LocationSummary.Provider>
    </main></div>
  </div>
}

const methodsById = {home:PICKUP_HOME,pickup:PICKUP_POINT,delivery:PICKUP_DELIVERY};
export function PickupEntry({tabs,config,choose}) {
  const [rows,setRows]=useState(null);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    async function load(){
      const list=[];
      for(let offset=0;;offset+=500){
        const {data,error}=await sb.from("purchases")
          .select("id,order_id,price,paid_price,picked_up,collected,received_amount,remitted_amount,pickup_point")
          .in("pickup_point",tabs.map(id=>methodsById[id])).eq("ready_for_pickup",true)
          .eq("collected",false).not("order_id","is",null).order("id").range(offset,offset+499);
        if(!active)return;
        if(error)throw error;
        list.push(...data);
        if(data.length<500)break;
      }
      setRows(list);
    }
    setFailed(false);
    load().catch(()=>{if(active)setFailed(true)});
    return ()=>{active=false};
  },[tabs,retry]);
  const received=rows?.filter(r=>r.picked_up) || [];
  return <>
    {failed ? <button className="white" onClick={()=>setRetry(n=>n+1)}>تعذّر تحميل الإحصائيات · إعادة المحاولة</button> :
      !rows ? <p role="status">جاري التحميل…</p> : <Stats entries={[
        ["بانتظار الاستلام",rows.length-received.length,Boxes],["تم الاستلام",received.length,CheckCircle],
        ["متبقي على المستلمين",money(received.reduce((n,r)=>n+remainingAmount(r),0)),Clock],
        ["بانتظار التحصيل",money(received.reduce((n,r)=>n+collectibleAmount(r),0)),Banknote]
      ]}/>}
    <nav className="ops-destinations" aria-label="مواقع الاستلام">{tabs.map(id=>{
      const Icon=id==="home"?House:id==="delivery"?Truck:MapPin;
      return <button className="white" key={id} onClick={()=>choose(id)}><Icon/>{config[id].label}<ChevronLeft/></button>
    })}</nav>
  </>;
}

function Stats({ entries }) {
  return <div className="ops-stats">{entries.map(([label,value,Icon])=><div key={label}>
    <span><Icon/></span><div><small>{label}</small><strong>{value}</strong></div>
  </div>)}</div>
}

function Group({ name, children, action }) {
  return <section className="ops-group"><div className="ops-line"><h3>{name}</h3>{action}</div>{children}</section>
}

export function PickupWorkspace({ rows, orders, sections, all, toggle, selected, picker, search, setSearch, results, searching, openResult, error, loading, refresh, point, globalCollect, globalAmount, board, table, review }) {
  const [paying,setPaying] = useState(false);
  const [queryingLocation,setQueryingLocation] = useState(false);
  const [instantBusy,setInstantBusy] = useState(false);
  async function collectLocation() {
    if (!admin || locked) return;
    setQueryingLocation(true);
    try { await globalCollect(); } finally { setQueryingLocation(false); }
  }
  const locked = !!table.busy || paying || instantBusy || queryingLocation;
  const [filter,setFilter] = useState("all");
  const [showResults,setShowResults] = useState(false);
  const [grouped,setGrouped] = useState(true);
  const [instant,setInstant] = useState(false);
  const [term,setTerm] = useState("");
  const admin = table.role==="rahaf";
  const received = rows.filter(r=>r.picked_up);
  const due = r=>r.picked_up && remainingAmount(r)>0;
  const eligible = table.eligible || canCollectPayment;
  function matches(row) {
    switch (filter) {
      case "waiting": return !row.picked_up;
      case "received": return row.picked_up;
      case "debt": return due(row) && paidAmount(row)>0;
      case "full": return row.picked_up && remainingAmount(row)===0;
      case "pending": return eligible(row);
      default: return true;
    }
  }
  const filterRows = list=>searchByName(list,search,r=>r.customer_name).filter(matches);
  const displayed = filterRows(rows);
  const waiting = rows.length-received.length;







  const groups = board?.active ? [{id:"wait",name:"غير مستلم",purchases:displayed.filter(r=>!r.picked_up)},{id:"received",name:"تم الاستلام",purchases:displayed.filter(r=>r.picked_up)}]
    : all && grouped ? sections.map(s=>({...s,purchases:filterRows(s.purchases)})).filter(s=>s.purchases.length)
    : [{id:"flat",name:all?"كل الطلبات":selected?.orderName,purchases:displayed}];
  function action(items,label) {
    const pending=items.filter(eligible);
    return admin && <button className="mainbtn" disabled={locked || loading || !pending.length} onClick={()=>table.collect(pending)}><Banknote/>{label} {money(pending.reduce((s,r)=>s+collectibleAmount(r),0))}</button>
  }
  function choose(r) { setShowResults(false); setFilter("all"); setSearch(""); openResult(r); }
  useEffect(()=>{
    if(table.highlight) document.querySelector(".ss-ops tr[data-match=true]")?.scrollIntoView({block:"center"});
  },[table.highlight,loading]);
  if (table.role === "tulkarmgher") return <StaffQueue {...{rows,orders,table,refresh,loading,error}}/>;
  return <>
    {admin && <a className="white" href={previewRoute("#/finance?view=collections",hashSearch())}>إيصالات التحصيل</a>}
    {review}
    {!admin && !instant && <Stats entries={[
      ["بانتظار الاستلام",waiting,Boxes],["تم الاستلام",received.length,CheckCircle],
      ["متبقي على المستلمين",money(received.reduce((s,r)=>s+remainingAmount(r),0)),Clock],

    ]}/>}
    <div className="ops-line">

      <nav aria-label="نوع الاستلام"><button aria-pressed={!instant} disabled={locked} onClick={()=>setInstant(false)}>المشتريات <b>{rows.length}</b></button>
        <button aria-pressed={instant} disabled={locked} onClick={()=>setInstant(true)}>استلام فوري</button></nav>
      {instant?<input type="search" aria-label="بحث باسم الزبون" placeholder="بحث باسم الزبون" value={term} onChange={e=>setTerm(e.target.value)}/>:
      <><div className="ops-search" onFocus={()=>setShowResults(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setShowResults(false)}} onKeyDown={e=>{if(e.key==="Escape")setShowResults(false)}}><label className="flex"><Search/><input type="search" aria-label="بحث باسم الزبون" placeholder="بحث باسم الزبون" disabled={locked} value={search} onChange={e=>{setShowResults(true);setSearch(e.target.value)}}/></label>
        {showResults && search.trim().length>=2 && <div>{searching?"جاري البحث…":results.map(r=><button key={r.id} onClick={()=>choose(r)}>{r.customer_name} · {r.orderName} {money(agreedAmount(r))}</button>)}</div>}</div>
      <select aria-label="حالة الدفع" disabled={locked} value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">كل الحالات</option><option value="waiting">غير مستلم</option><option value="received">تم الاستلام</option>
        <option value="debt">دفعات جزئية</option><option value="full">دفع كامل</option>{admin && <option value="pending">بانتظار التحصيل</option>}
      </select><IconButton icon={RefreshCw} label="تحديث" disabled={loading||locked} onClick={()=>refresh()}/></>}
    </div>
    {instant?<InstantPickupSection preview onPaymentBusy={setInstantBusy} pickupPoint={point} role={table.role} search={term}/>:<>
      <div className="ops-line">
        {toggle && <nav aria-label="عرض الطلبيات"><button disabled={locked} aria-pressed={all} onClick={()=>toggle(true)}>كل الطلبات</button><button disabled={locked} aria-pressed={!all} onClick={()=>{toggle(false);picker()}}>حسب الطلبات</button></nav>}
        {!all && <button className="white" disabled={locked} onClick={picker}><Package/>{selected?.orderName||"الطلبات"}</button>}
        {!admin && all && <button className="white" aria-pressed={grouped} disabled={locked} onClick={()=>setGrouped(!grouped)}><List/>{grouped?"قائمة موحدة":"تجميع حسب الطلب"}</button>}
        {board && <button className="white" disabled={locked} onClick={board.toggle}><Columns2/>{board.active?"جدول":"لوحة"}</button>}
        {(groups.length>1 || !groups.length) && action(displayed,"تحصيل المعروض")}
        {admin && globalCollect && !all && <button disabled={locked || loading || !globalAmount} onClick={collectLocation}>تحصيل كل الطلبات بالموقع {money(globalAmount)}</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {loading?<p className="ops-empty" role="status">جاري التحميل…</p>:<div className={board?.active?"ops-board":""}>
        {!displayed.length && <p className="ops-empty">لا توجد مشتريات</p>}
        {!!displayed.length && groups.map(g=><Group key={g.id} name={(g.orderName||g.name||"الطلبات")+" · "+g.purchases.length} action={action(g.purchases,"تحصيل")}>
          <PickupTable {...table} onPaying={setPaying} paying={paying} rows={g.purchases}/>
        </Group>)}
      </div>}
    </>}
  </>
}

export function CollectionsWorkspace({ methods,total,overall,selected,picker,transfer,loading,error,refresh }) {
  const [term,setTerm]=useState("");
  const [status,setStatus]=useState("all");
  const sum=k=>methods.reduce((n,m)=>n+m.summary[k],0);
  return <>
    <a className="white" href={previewRoute("#/finance?view=collections",hashSearch())}>إيصالات التحصيل</a>
    <Stats entries={[["إجمالي التحصيل لكل الطلبات",money(overall),Wallet],["إجمالي الطلبية",money(total),Receipt],["محصّل ومستلم",money(sum("pickedCollectedSum")),CheckCircle],["مستلم وغير محصّل",money(sum("pickedNotCollectedSum")),Clock]]}/>
    <div className="ops-line"><button className="mainbtn" onClick={picker}><Package/>{selected?.orderName||"الطلبات"}</button>
      <input type="search" aria-label="بحث باسم الزبون" placeholder="بحث باسم الزبون" value={term} onChange={e=>setTerm(e.target.value)}/>
      <select aria-label="حالة التحصيل" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">كل المستلمين</option><option value="yes">محصّل</option><option value="no">غير محصّل</option></select>
      <IconButton label="تحديث" icon={RefreshCw} onClick={()=>refresh()} disabled={loading}/>
    </div>
    {error && <p role="alert">{error}</p>}
    {loading?<p role="status">جاري التحميل…</p>:!selected?<p>لا توجد طلبيات</p>:methods.map(m=><Group key={m.id} name={m.label}>
      <div className="ops-line">{[["pickedCollected","محصّل ومستلم"],["pickedNotCollected","مستلم وغير محصّل"],["notPickedNotCollected","غير مستلم وغير محصّل"]].map(([key,label])=><span key={key}>{label} ({m.summary[key+"Count"]}) · {money(m.summary[key+"Sum"])}</span>)}</div>
      {searchByName(m.list,term,r=>r.customer_name).filter(r=>r.picked_up && (status==="all" || r.collected===(status==="yes"))).map(r=><div key={r.id} className="ops-line ops-summary"><strong>{r.customer_name}</strong>{money(agreedAmount(r))}<small>{r.collected?"محصّل":"غير محصّل"}</small><button disabled={!!r.collected} onClick={()=>transfer(r)}>نقل</button></div>)}
    </Group>)}
  </>
}
import HelpLink from "../common/HelpLink";
