import { useState, useEffect, useRef } from "react";
import { Package, ShoppingBag, Layers, Tag, Wallet, Plus, Settings, Archive, ArrowRightLeft, ChevronDown, LayoutGrid, List, ListFilter, MapPin, Images, MessageCircle, Pencil, Ellipsis, ChevronRight, ChevronLeft, Link } from "lucide-react";
import { IconButton, Panel } from "./WorkspaceShell";
import OrderStatusDropdown from "../orders/OrderStatusDropdown";
import SessionLoader from "../common/SessionLoader";
import { formatPickupDisplayLabel } from "../../lib/pickup";
import { canArchivePurchase } from "../../lib/abandonedPurchases";
import { Scale } from "lucide-react";
import PurchaseCategoryLabels from "../orders/PurchaseCategoryLabels";
import { PURCHASE_CATEGORIES } from "../../lib/purchaseCategories";

const money = value => <bdi dir="ltr">{Number(value ?? 0).toLocaleString("en-US",{minimumFractionDigits:2, maximumFractionDigits:2})} <i>₪</i></bdi>;
const locationOf = row => formatPickupDisplayLabel(row.pickup_point, "-");

function Gallery({ images, open }) {
  const [index,set] = useState(0);
  const current = index % images.length;
  if (!images.length) return <div className="gallery blank"><Images/>لا توجد صور</div>;
  const step = delta => set((current + delta + images.length) % images.length);
  return <div className="gallery">
    {images.slice(0,3).map((_, offset) => {
      const i = (current + offset) % images.length;
      return <button key={images[i].url} aria-label={"عرض الصورة " + (i+1)} onClick={() => open(i)}>
        <img loading="lazy" src={images[i].url} alt={"صورة " + (i+1)}/>
      </button>;
    })}
    <em><Images/>{current+1}/{images.length}</em>
    {images.length > 1 && <div className="slides">
      <IconButton label="الصورة السابقة" icon={ChevronLeft} onClick={() => step(-1)}/>
      <IconButton label="الصورة التالية" icon={ChevronRight} onClick={() => step(1)}/>
    </div>}
  </div>;
}

function PurchaseCard({ row, actions }) {
  const [panel,show] = useState("");
  const {isReem,isRahaf,editMode,selectedOrder,highlightPurchaseId} = actions;
  const ref = useRef(null);
  const highlight = row.id === highlightPurchaseId;
  useEffect(() => { if (highlight) ref.current.scrollIntoView({block:"center",behavior:"smooth"}); },[highlight]);
  const images = (row.images || []).filter(img => img.url);
  const open = index => actions.onOpenLightbox(images,index,row.customer_name);
  const edit = isRahaf && editMode && !row.abandoned_at;
  const run = fn => () => { show(""); fn(row); };
  const notes = (isRahaf || isReem) && row.note;
  return <article ref={ref} className={"card" + (highlight ? " highlighted" : "")}>
    <div className="content"><div className="detail">
      <div className="person"><h3 title={row.customer_name}>{row.customer_name}</h3>
        <IconButton label="إجراءات" icon={Ellipsis} className="push" onClick={() => show("details")}/></div>
      <div className="location"><MapPin/>{locationOf(row)} · {row.qty} قطعة</div>
      {actions.isUnassigned && <PurchaseCategoryLabels categories={row.purchase_categories}/>}
      {row.abandoned_at && <small className="amber">في أرشيف المتروكات</small>}
      <div className="price">
        {!isReem && <div><small>السعر الأصلي</small><b>{money(row.price)}</b></div>}
        <div><small>المتفق عليه</small><b>{money(row.paid_price ?? row.price)}</b></div>
      </div>
      {notes && <div className="note" title={row.note}>{row.note}</div>}
    </div><Gallery images={images} open={open}/></div>
    <footer>
      {isRahaf && selectedOrder.arrived && !row.abandoned_at && <button className="wa" title="واتساب" onClick={() => show("wa")}><MessageCircle/>واتساب</button>}
      <button disabled={!images.length} title="صور السلة" onClick={() => open(0)}><Images/>صور السلة</button>
      {!!row.links?.length && <IconButton label="روابط" icon={Link} onClick={() => show("details")}/>}
      {edit && <IconButton label="تعديل" icon={Pencil} onClick={run(actions.onEditPurchase)}/>}
    </footer>
    {panel && <Panel title={row.customer_name} close={() => show("")}>
      {panel === "wa" ? <>
        <button className="full teal" onClick={run(actions.onInquireWhatsapp)}>استعلام عن نقطة الاستلام</button>
        <button className="full teal" onClick={run(actions.onNotifyWhatsapp)}>إعلام بوصول الطلب</button>
      </> : <>
        <p>{locationOf(row)} · {row.qty} قطعة</p>
        {!isReem && <p>السعر الأصلي: {money(row.price)}</p>}
        <p>المتفق عليه: {money(row.paid_price ?? row.price)}</p>
        {notes && <p>{row.note}</p>}
        {row.links?.map((url,i) => <a key={i} href={url} target="_blank" rel="noreferrer">رابط {i+1} </a>)}
        {edit && <>
          <button className="full white" onClick={run(actions.onEditPurchase)}>تعديل</button>
          <button className="full white" onClick={run(actions.onMarkPaid)}>تعديل المدفوع</button>
          {!actions.isUnassigned && <button className="full white" disabled={!canArchivePurchase(row)} onClick={run(r => actions.onArchivePurchases([r]))}>نقل إلى أرشيف المتروكات</button>}
          <button className="full white danger" onClick={run(actions.onDeletePurchase)}>حذف</button>
        </>}
      </>}
    </Panel>}
  </article>;
}

export default function OrdersWorkspace(p) {
  const [list,setList] = useState(false);
  const [filter,setFilter] = useState("");
  const [panel,show] = useState("");
  const {selectedOrder:o,purchaseStats:s,filteredPurchases:rows,isRahaf,editMode} = p;
  useEffect(() => { setFilter(""); show(""); },[o?.id,p.highlightPurchaseId,p.isUnassigned]);
  if (!o) return <main className="empty"><button className="white" onClick={p.openPicker}><List/>اختاري طلبًا</button></main>;
  const busy = p.purchasesLoading || !!p.purchasesError;
  const editable = isRahaf && editMode;
  const visible = !p.isUnassigned && filter ? rows.filter(row => locationOf(row) === filter) : rows;
  const run = fn => () => { show(""); fn(); };
  const metrics = [
    ["المشتريات",s.count,ShoppingBag,"pale"],["عدد القطع",s.totalQty,Layers,""],
    ...(!p.isReem ? [["السعر الأصلي",money(s.totalOriginalPrice),Tag,""]] : []),
    ["السعر المتفق عليه",money(s.totalPaidPrice),Wallet,"teal"]
  ];
  return <main>
    {p.isUnassigned ? <div className="top ss-pool">
      <span className="brand"><Layers/></span><h1>مشتريات غير معيّنة</h1>
      {editable && <>
        <button className="push mainbtn" onClick={p.onOpenAddModal}><Plus/>إضافة مشترى</button>
        <button className="white" disabled={busy || !rows.length} onClick={() => p.onOpenOrderTransfer(rows)}><ArrowRightLeft/>نقل المشتريات</button>
        <button className="pale" disabled={busy || !rows.length} onClick={() => p.onOpenComparison(rows)}><Scale/>مقارنة التقسيم</button>
      </>}
    </div> : <div className="top">
      <span className="brand"><Package/></span>
      <div className="identity"><h1><bdi title={o.name}>{o.name}</bdi><IconButton icon={ChevronDown} label="تغيير الطلبية" onClick={p.openPicker}/></h1>
        <small>#{o.orderNo} · أُنشئ {new Date(o.createdAt).toLocaleDateString("ar-EG-u-nu-latn",{day:"numeric",month:"long",year:"numeric"})}</small>
      </div>
      {editable && <>
        <div className={"state "+p.selectedOrderStatus}><OrderStatusDropdown value={p.selectedOrderStatus} onChange={p.onUpdateOrderStatus}
          disabled={p.orderStatusSaving || p.orderStatusLocked} lockCollected={p.orderStatusLocked}/></div>
        <button className="white" type="button" disabled={p.orderStatusLocked} onClick={p.onEditOrderCosts}>تعديل التكاليف</button>
        <button className="push mainbtn" onClick={p.onOpenAddModal}><Plus/>إضافة مشترى</button>
      </>}
    </div>}
    <div className="metrics" aria-live="polite">{metrics.map(([label,value,Icon,color]) => <div className="metric" key={label}>
      <span className={"sym "+color}><Icon/></span><div><small>{label}</small><strong>{busy ? "—" : value}</strong></div>
    </div>)}</div>
    <div className="tools"><h2>المشتريات</h2><span className="pill pale">{visible.length}</span>
      {editable && !p.isUnassigned && <IconButton icon={Settings} label="إجراءات الطلب" onClick={() => show("actions")}/>}
      {p.isUnassigned ? <div className="push ss-categories" role="group" aria-label="تصفية حسب التصنيف">
        {[{value:"all",label:"الكل"}, ...PURCHASE_CATEGORIES].map(({value,label}) =>
          <button key={value} aria-pressed={p.unassignedCategory === value} onClick={() => p.onUnassignedCategoryChange(value)}>{label}</button>)}
      </div> : <button className={"push "+(filter ? "pale" : "white")} onClick={() => show("filter")}><ListFilter/>{filter || "تصفية"}</button>}
      <div className="switch">{[LayoutGrid,List].map((Icon,i) => <IconButton key={i} icon={Icon} label={i ? "قائمة":"بطاقات"} aria-pressed={list===!!i} className={list===!!i ? "selected":""} onClick={() => setList(!!i)}/>)}</div>
    </div>
    {p.customersError && <p role="alert">{p.customersError}</p>}
    {p.purchasesLoading ? <SessionLoader/> : p.purchasesError ? <p role="alert">{p.purchasesError}</p> :
      <div className={"grid"+(list ? " list":"")}>{visible.length ? visible.map(row => <PurchaseCard key={row.id} row={row} actions={p}/>) : <div className="empty">لا توجد مشتريات مطابقة.</div>}</div>}
    {panel === "actions" && editable && <Panel title="إجراءات الطلب" close={() => show("")}>
      <button className="full white" onClick={run(p.onOpenOrderSettings)}><Settings/>إعدادات الطلب</button>
      <button className="full white" disabled={busy || !visible.length || o.arrived || o.placedAtPickup || o.allCollected} onClick={run(() => p.onOpenOrderTransfer(visible))}><ArrowRightLeft/>نقل المشتريات ({visible.length})</button>
      <button className="full white" disabled={busy || !visible.some(canArchivePurchase)} onClick={run(() => p.onArchivePurchases(visible))}><Archive/>نقل إلى أرشيف المتروكات</button>
    </Panel>}
    {panel === "filter" && <Panel title="تصفية حسب مكان الاستلام" close={() => show("")}>
      {["",...new Set(rows.map(locationOf))].map(value => <button key={value} className={"full "+(filter===value?"pale":"white")} onClick={run(() => setFilter(value))}>{value || "كل المواقع"}</button>)}
    </Panel>}
  </main>;
}
