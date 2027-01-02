import HelpLink from "../../common/HelpLink";
import { previewRoute } from "../../../lib/previewRoute";
import FinanceActions from "./FinanceActions";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeftRight, Banknote, BookOpen, ChartNoAxesCombined, ChevronLeft, Coins, HandCoins, LayoutDashboard, LoaderCircle, Plus, ReceiptText, RefreshCw, Wallet, X } from "lucide-react";
import { useAuthProfile } from "../../../hooks/useAuthProfile";
import { formatDateTime } from "../../../lib/dateFormat";
import SheStoreLogo from "../../common/SheStoreLogo";
import SessionLoader from "../../common/SessionLoader";
import { useFinanceWorkspace } from "./useFinanceWorkspace";
import { FinanceReports, FinancialTimeline, Money, OrderProfitability, PaymentWorkspace, ProfitProfiles } from "./FinanceViews";
import "./finance-workspace.css";
import { PickupFrame } from "../../redesign/PickupWorkspace";
import FinanceOverview from "./FinanceOverview";
import "./finance-preview.css";

import FamilyLoans from "./FamilyLoans";
const TABS = [
  { id: "overview", label: "نظرة عامة", icon: LayoutDashboard },
  { id: "profits", label: "الأرباح", icon: Coins },
  { id: "orders", label: "الطلبات", icon: ReceiptText },
  { id: "collections", label: "التحصيل", icon: HandCoins },
  { id: "family", label: "ديون العائلة", icon: Wallet },
  { id: "timeline", label: "السجل المالي", icon: ArrowLeftRight },
];
const ACTIONS = [
  { label: "تحصيل", href: "#/pickup-dashboard", icon: HandCoins },
  { label: "مصروف", href: "#/finance?tab=cash", icon: Wallet },
  { label: "دفع أرباح", href: "#/finance?tab=profits", icon: Banknote }
];

export default function FinanceWorkspace({ redesign = false, embedded = false }) {
  const { profile } = useAuthProfile();
  const allowed = !profile.loading && profile.authenticated && profile.role === "rahaf";
  const { data, loading, error, refresh } = useFinanceWorkspace(allowed);
  const location = useLocation();
  const navigate = useNavigate();
  const requestedView = new URLSearchParams(location.search).get("view");
  const activeTab = TABS.some((tab) => tab.id === requestedView) ? requestedView : "overview";
  const [selectedParty, setSelectedParty] = useState(redesign ? "home" : null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [action,setAction] = useState(null);
  const [notice,setNotice] = useState("");
  function openAction(type, options={}) {
    setActionsOpen(false);
    setNotice("");
    setAction({type,...options});
  }
  function completed(message) {
    setAction(null);
    setNotice(message);
    refresh();
  }
  const closeActions = () => setActionsOpen(false);
  const changeTab = (view) => {
    setActionsOpen(false);
    const params = new URLSearchParams(location.search);
    params.delete("tab");
    params.set("view",view);
    navigate({ pathname: location.pathname, search: params.toString() });
  };
  const openParty = (party) => { setSelectedParty(party); changeTab("profits"); };

  if (profile.loading) return <SessionLoader />;
  if (!allowed) return <main className="fw-state" dir="rtl"><h1>{profile.authenticated ? "لا توجد صلاحية" : "يلزم تسجيل الدخول"}</h1><a href={previewRoute(profile.authenticated ? "#/orders" : "#/login", location.search)}>العودة</a></main>;

  const Frame = redesign ? PickupFrame : PlainFrame;
  const Content = redesign ? "div" : "main";
  const Heading = redesign ? "div" : "header";
  const actions = ACTIONS.map(action => ({...action, href:previewRoute(action.href,location.search)}));
  return <Frame title="المالية" activePage="finance" role={profile.role} embedded={embedded}>
    <div className={`fw-workspace ${redesign ? "fw-preview" : ""} ${embedded ? "fw-embedded" : ""}`} dir="rtl">
    {!redesign && !embedded ? <header className="fw-site-header"><div className="fw-site-brand"><SheStoreLogo className="fw-logo" imageClassName="fw-logo-image" /><strong>شي ستور</strong></div><HelpLink role={profile.role}/><nav aria-label="القائمة الرئيسية"><a href={previewRoute("#/orders",location.search)}>الطلبيات</a><a href={previewRoute("#/pickup-dashboard",location.search)}>نقاط الاستلام</a><a href="#/finance?workspace=1" aria-current="page">المالية</a></nav><a className="fw-legacy-link" href="#/finance?legacy=1">المالية الحالية</a></header> : null}
    <Content className="fw-main">
      <Heading className="fw-heading"><div>{redesign && <span className="m5-label">آخر تحديث</span>}{!redesign && <><div className="fw-heading-eyebrow">شي ستور <span>معاينة</span></div><h1>المساحة المالية</h1></>}</div><div className="fw-heading-meta"><span>{data ? `آخر تحديث ${formatDateTime(data.snapshotAt)}` : ""}</span>{redesign && <button className="m5-quick" aria-expanded={actionsOpen} onClick={()=>setActionsOpen(!actionsOpen)}><Plus size={18}/>عمليات مالية</button>}{redesign && <a className="m5-original" href="#/finance?legacy=1">المالية الحالية</a>}<button className="fw-icon-button" disabled={loading} onClick={refresh} aria-label="تحديث البيانات المالية" title="تحديث"><RefreshCw size={18} className={loading ? "fw-spin" : ""} /></button></div></Heading>
      <nav className="fw-tabs" aria-label="أقسام المالية">{TABS.map(({ id, label, icon: Icon }) => <button key={id} aria-current={activeTab === id ? "page" : undefined} onClick={event => {
          changeTab(id);
          if (redesign) event.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});
        }}><Icon size={17} />{label}</button>)}</nav>
      {redesign && notice && <div role="status" className="fa-saved">{notice}<button onClick={()=>setNotice("")}>إغلاق</button></div>}
      {redesign && action && <FinanceActions action={action} close={()=>setAction(null)} done={completed}/>}
      {error ? <div className="fw-error" role="alert"><strong>تعذر تأكيد البيانات المالية</strong><p>{error}</p><button onClick={refresh}>إعادة المحاولة</button></div> : null}
      {loading && !data ? <div className="fw-loading" role="status"><LoaderCircle className="fw-spin" size={24} /><span>جاري تحميل السجلات المالية</span></div> : null}
      {data ? <>
        {!redesign && activeTab !== "overview" ? <div className="fw-summary-strip" aria-label="الأرصدة الحالية"><div><Wallet size={17} /><span>مصاري البيت</span><Money value={data.cash} /></div><div><span>بانتظار التحصيل</span><Money value={data.awaiting} /></div><div><span>ديون الزبائن</span><Money value={data.debt} /></div><div><span>استحقاقات الأرباح</span><Money value={data.entitlement} /></div></div> : null}
        <div className="fw-view" key={activeTab} aria-busy={loading}>
          {activeTab === "overview" ? redesign ? <FinanceOverview openAction={openAction} data={data} changeTab={changeTab} openParty={openParty}/> : <>
            <div className="fw-bento">
              <section className="fw-cash-module"><div className="fw-section-heading"><span><Wallet size={20} />مصاري البيت</span><span className="fw-status-dot">الرصيد الحالي</span></div><Money value={data.cash} /><div className="fw-cash-footer"><span>نقد متاح في البيت</span><a href="#/finance?workspace=1&view=timeline">سجل الحركات<ChevronLink /></a></div></section>
              <button className="fw-metric fw-metric-collection" onClick={() => changeTab("collections")}><HandCoins size={22} /><span>بانتظار التحصيل</span><Money value={data.awaiting} /><small>دفعات مسجّلة لدى نقاط الاستلام<ChevronLink /></small></button>
              <div className="fw-metric"><BookOpen size={22} /><span>ديون الزبائن</span><Money value={data.debt} /><small>المتبقي من الأسعار المتفق عليها</small></div>
              <section className="fw-entitlements"><div><h2>استحقاقات الأرباح</h2><Money value={data.entitlement} /></div><div className="fw-entitlement-people">{data.balances.map((balance) => <button key={balance.party} onClick={() => openParty(balance.party)}><span className={`fw-avatar fw-avatar-${balance.party}`}>{({ home: "ب", rahaf: "ر", mira: "م" })[balance.party]}</span><span>{({home:"البيت",rahaf:"رهف",mira:"ميرا"})[balance.party]}</span><Money value={balance.balance} /><ChevronLink /></button>)}</div></section>
            </div>
            {!redesign && <div className="fw-quick-actions" aria-label="عمليات مالية">{actions.map(({ label, href, icon: Icon }) => <a className="fw-command" key={label} href={href}><Icon size={18} />{label}</a>)}</div>}
            <div className="fw-overview-bottom"><OrderProfitability orders={data.orders} compact /><FinancialTimeline data={data} compact /></div>
          </> : null}
          {activeTab === "family" && <FamilyLoans data={data} refresh={refresh}/>}
          {activeTab === "profits" ? <ProfitProfiles refresh={refresh} openAction={openAction} preview={redesign} data={data} selected={selectedParty} onSelect={setSelectedParty} /> : null}
          {activeTab === "orders" ? <OrderProfitability openAction={redesign ? openAction : null} orders={data.orders} /> : null}
          {activeTab === "collections" ? <><PaymentWorkspace key={activeTab} data={data} mode={activeTab} /><FinancialTimeline receiptsOnly refresh={refresh} data={data} /></> : null}
          {activeTab === "timeline" ? <FinancialTimeline refresh={refresh} openAction={redesign ? openAction : null} preview={redesign} data={data} /> : null}
        </div>
      </> : null}
    </Content>
    <div className={"fw-mobile-actions"+(actionsOpen?" is-open":"")}>{actionsOpen ? <nav onClick={redesign ? closeActions : undefined} aria-label="عمليات مالية">{actions.map(({ label, href, icon: Icon }) => <a key={label} href={href} onClick={e=>{if(redesign && href.includes("tab=")){e.preventDefault();openAction(href.includes("?tab=cash")?"expense":"payout");}}}><Icon size={18} />{label}</a>)}</nav> : null}<button className="fw-fab" title="عمليات مالية" aria-label={actionsOpen ? "إغلاق العمليات المالية" : "فتح العمليات المالية"} aria-expanded={actionsOpen} onClick={() => setActionsOpen((value) => !value)}>{actionsOpen ? <X size={23} /> : <Plus size={23} />}</button></div>
  </div></Frame>;
}

function PlainFrame({children}) { return children; }

function ChevronLink() { return <ChevronLeft size={16} aria-hidden="true" />; }
