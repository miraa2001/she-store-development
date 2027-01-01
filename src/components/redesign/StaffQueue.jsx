import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchInstantPickups, INSTANT_PICKUPS_CHANGED } from "../../lib/instantPickups";
import { PICKUP_POINT } from "../../lib/pickup";
import { searchByName } from "../../lib/search";
import PickupTable from "./PickupTable";
import { IconButton } from "./WorkspaceShell";

export default function StaffQueue({ rows, orders, table, refresh, loading, error }) {
  const [search,setSearch] = useState("");
  const [instant,setInstant] = useState([]);
  const [revision,setRevision] = useState(0);
  const [pending,setPending] = useState(true);
  const [failure,setFailure] = useState(false);
  const [paying,setPaying] = useState(false);
  useEffect(()=>{
    const reload = ()=>setRevision(n=>n+1);
    window.addEventListener(INSTANT_PICKUPS_CHANGED,reload);
    window.addEventListener("focus",reload);
    return ()=>{
      window.removeEventListener(INSTANT_PICKUPS_CHANGED,reload);
      window.removeEventListener("focus",reload);
    };
  },[]);
  useEffect(()=>{
    let active = true;
    setPending(true);
    setFailure(false);
    fetchInstantPickups(PICKUP_POINT).then(data=>{
      if(active) setInstant(data.filter(row=>!row.collected && row.pickup_point === PICKUP_POINT));
    }).catch(()=>{if(active) {setFailure(true);setInstant([]);}})
      .finally(()=>{if(active) setPending(false);});
    return ()=>{active=false;};
  },[revision]);
  const queue = useMemo(()=>{
    const drops = new Map(orders.map(o=>[o.id,o.placedAtPickupAt]));
    const combined = [
      ...rows.map(r=>({...r,drop:r.ready_for_pickup_at || drops.get(r.order_id)})),
      ...instant.map(r=>({...r,instant:true,drop:r.created_at}))
    ];
    const time = r=>Date.parse(r.drop) || 0;
    return searchByName(combined,search,r=>r.customer_name)
      .sort((a,b)=>time(b)-time(a)||a.id.localeCompare(b.id));
  },[rows,instant,orders,search]);
  const busy = loading || pending || table.busy;
  return <>
    <div className="ops-line">
      <input type="search" aria-label="بحث باسم الزبون" placeholder="بحث باسم الزبون" value={search} onChange={e=>setSearch(e.target.value)}/>
      <IconButton icon={RefreshCw} label="تحديث" disabled={busy||paying} onClick={()=>{setRevision(n=>n+1);refresh();}}/>
    </div>
    {error && <p role="alert">{error}</p>}
    {failure && <p role="alert">تعذر تحميل الاستلام الفوري</p>}
    {loading || pending ? <p role="status">جاري التحميل…</p> :
      queue.length ? <section className="ops-group"><PickupTable {...table} rows={queue} dates={false}
        onPaying={setPaying} paying={paying} saved={async()=>{setRevision(n=>n+1);await table.saved();}}/></section>
      : !failure && !error && <p className="ops-empty">لا توجد مشتريات</p>}
  </>;
}
