import { previewRoute, hashSearch } from "../../lib/previewRoute";
import { useEffect, useRef, useState } from "react";
import { Archive, Layers, Users, Bolt, Truck, Wallet, Package, House, Menu, Search, ChevronLeft, List, LogOut, X, Plus, Pencil, Trash2, Images } from "lucide-react";
import { getRoleLabel } from "../../lib/navigation";
import logo from "../../assets/She Store Logo - Upscaled.png";

const sections = {
  orders: ["الطلبات", Package], unassigned: ["مشتريات غير معيّنة", Layers],
  customers: ["العملاء", Users], instant: ["استلام فوري", Bolt], abandoned: ["أرشيف المتروكات", Archive]
};

export function IconButton({ label, icon: Icon, ...props }) {
  return <button type="button" title={label} aria-label={label} className="square" {...props}><Icon /></button>;
}

export function Panel({ title, close, children, variant = "", headerAction }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={variant} aria-label={title} onCancel={close}
    onClick={e => {
      if (e.target !== ref.current) return;
      const r = ref.current.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }}>
    <div className="bar"><h2>{title}</h2>{headerAction}<IconButton label="إغلاق" icon={X} className="white push" onClick={close}/></div>
    {children}
  </dialog>;
}

export function WorkspaceShell({ role, tabs, activeTab, navigateTab, links, signOut, search, setSearch, editMode, setEditMode, openPicker }) {
  const hint = activeTab === "customers" ? "بحث بالاسم أو الهاتف أو المدينة..." : "بحث باسم الزبون...";
  const [menu, setMenu] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    import("./workspace.css");
  }, []);
  useEffect(() => {
    function key(e) {
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open], [aria-modal=true]") &&
          !e.target.closest("textarea,input,select,[contenteditable]")) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const name = getRoleLabel(role);
  const rail = <aside className={menu ? "open" : ""}>
    <img className="logo" src={logo} alt="She Store"/>
    <label>إدارة الطلبات</label>
    {Object.entries(sections).filter(([id]) => tabs.includes(id)).map(([id,[label,Icon]]) =>
      <button key={id} data-tab={id} aria-current={id === activeTab ? "page" : undefined} className={id === activeTab ? "active" : ""} onClick={() => { setMenu(false); navigateTab(id); }}><Icon/>{label}</button>)}
    <hr/><label>الاستلام والمالية</label>
    {links.filter(item => item.id !== "orders").map(item => {
      const Icon = item.id === "finance" ? Wallet : item.id === "homepickup" ? House : Truck;
      return <a key={item.id} href={previewRoute(item.href, hashSearch())}><Icon/>{item.label}</a>;
    })}
    <div className="profile flex"><span className="avatar">{name[0]}</span><div>{name}
      {role === "rahaf" && <button className="mode-toggle" onClick={() => setEditMode(!editMode)}>{editMode ? "وضع المعاينة" : "وضع التعديل"}</button>}
    </div><IconButton icon={LogOut} label="تسجيل الخروج" onClick={signOut}/></div>
  </aside>;
  return <div className="ss-v2">
    {menu ? <Panel title="القائمة" variant="rail" close={() => setMenu(false)}>{rail}</Panel> : rail}
    <header className="wrap">
      <HelpLink role={role} />
      <IconButton icon={Menu} label="القائمة" className="mini" onClick={() => setMenu(true)}/>
      <div className="flex crumb"><span className="dim">شي ستور</span><ChevronLeft/><b>{sections[activeTab][0]}</b></div>
      <label className="search flex push"><Search/><input ref={input} type="search" aria-label={hint} placeholder={hint} value={search} onChange={e => setSearch(e.target.value)}/><kbd>/</kbd></label>
      {activeTab === "orders" && <button className="white picker" onClick={openPicker}><List/>الطلبيات</button>}
    </header>
  </div>;
}

export function OrderPicker({ open, onClose, groupedOrders, ordersLoading, ordersError, selectedOrderId, onSelectOrder, isRahaf,
  onCreateOrder, onCreateInstantPickup, onCleanupImages, cleaningImages, onRenameOrder, onDeleteOrder, statusLabel }) {
  if (!open) return null;
  const action = fn => () => { onClose(); fn(); };
  return <div className="ss-v2"><Panel title="الطلبيات" variant="drawer" close={onClose} headerAction={isRahaf && <HelpLink role="rahaf" />}>
    {isRahaf && <>
      <div className="flex"><button className="mainbtn" onClick={action(onCreateOrder)}><Plus/>طلب جديد</button>
        <button className="white" onClick={action(onCreateInstantPickup)}><Bolt/>إضافة مستلم فوري</button></div>
      <button className="full pale" disabled={cleaningImages} onClick={onCleanupImages}><Images/>تحقق من الصور منتهية الصلاحية</button>
    </>}
    {ordersLoading ? <p role="status">جارٍ التحميل...</p> : ordersError ? <p role="alert">{ordersError}</p> :
      !groupedOrders.length ? <p>لا توجد طلبيات</p> : groupedOrders.map(group =>
        <section key={group.month}><div className="notice">{group.month} ({group.orders.length})</div>
          {group.orders.map(order => <div className="flex pick-row" key={order.id}>
            <button className={"full orderRow " + (order.id === selectedOrderId ? "pale" : "white")} onClick={action(() => onSelectOrder(order.id))}>
              <span className="split"><bdi>{order.name}</bdi><bdi>{order.amountLabel}</bdi></span>
              <span className="split"><small>#{order.orderNo} · {order.purchaseCount} مشتريات</small><small>{statusLabel(order.status)}</small></span>
            </button>
            {isRahaf && <div><IconButton icon={Pencil} label="تعديل اسم الطلب" onClick={action(() => onRenameOrder(order))}/>
              <IconButton icon={Trash2} label="حذف الطلب" onClick={action(() => onDeleteOrder(order))}/></div>}
          </div>)}
        </section>)}
  </Panel></div>;
}
import HelpLink from "../common/HelpLink";
