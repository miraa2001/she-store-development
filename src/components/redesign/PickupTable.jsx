import { useEffect, useRef, useState } from "react";
import { ArrowRightLeft, Pencil, Trash2, Check, X } from "lucide-react";
import { formatILS } from "../../lib/orders";
import { formatDateTime } from "../../lib/dateFormat";
import { agreedAmount, paidAmount, remainingAmount, collectibleAmount, canCollectPayment } from "../../lib/payments";
import PurchasePaymentControl, { PickupReceiptLog } from "../pickup/PurchasePaymentControl";
import { Panel, IconButton } from "./WorkspaceShell";

export function useCollectionReview() {
  const [review, setReview] = useState(null);
  const pending = useRef(null);
  useEffect(() => () => pending.current?.(false), []);
  function ask(items, total) {
    if (pending.current) return Promise.resolve(false);
    return new Promise(resolve => {
      pending.current = resolve;
      setReview({ items, total });
    });
  }
  function finish(ok) {
    pending.current?.(ok);
    pending.current = null;
    setReview(null);
  }
  return [ask, review && <Panel title="تأكيد التحصيل" close={() => finish(false)} variant="ops-confirm">
    <strong>{formatILS(review.total)} ₪</strong>
    <p>{review.items.length} مشتريات</p>
    {review.items.some(r=>!r.customer_name) && <small>يشمل كل الطلبات في الموقع المحدد</small>}
    {review.items.map(r => <div className="split" key={r.id}><span>{r.customer_name || String(r.id).slice(0,8)}</span><b>{formatILS(collectibleAmount(r))} ₪</b></div>)}
    <footer className="flex"><button className="mainbtn" onClick={() => finish(true)}>تأكيد التحصيل</button><button onClick={() => finish(false)}>إلغاء</button></footer>
  </Panel>];
}

export function money(n) { return <bdi>{formatILS(n)} ₪</bdi>; }

export default function PickupTable({ onPaying, paying: siblingBusy, rows, role, instant=false, saved, collect, busy, transfer, remove, photos, editor, dates, bind, highlight, eligible=canCollectPayment }) {
  const admin = role === "rahaf";
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    if (!paying || !onPaying) return;
    onPaying(true);
    return () => onPaying(false);
  }, [paying, onPaying]);
  return <div className="ops-scroll"><table><thead><tr>
    <th>الزبون</th><th>المتفق عليه</th><th>الاستلام والدفع</th><th>المدفوع</th><th>المتبقي</th>{admin && <th>التحصيل</th>}
    {dates && <th>التاريخ</th>}{admin && <th>الإجراءات</th>}{admin && <th>مؤكد عبر</th>}
  </tr></thead><tbody>{rows.map(r => {
    const editing = editor?.id === r.id;
    const locked = busy || paying || siblingBusy;
    return <tr key={(r.instant ? "instant:" : "purchase:")+r.id} ref={node => bind?.(r.id,node)} data-id={r.id} data-done={!!r.picked_up} data-match={highlight===r.id}>
      <td data-label="الزبون"><strong>{r.customer_name}</strong>
        {!!photos && !!r.images?.length && <div className="ops-photos">{r.images.map((url,i)=><button key={i} aria-label={r.customer_name+" صورة "+(i+1)} onClick={()=>photos(r.images,i,r.customer_name)}><img src={url} alt="" loading="lazy"/></button>)}</div>}
      </td>
      <td data-label="المتفق عليه">{editing ? <form onSubmit={e=>{e.preventDefault();if(!editor.saving)editor.save()}}>
        <input type="number" aria-label="السعر المتفق عليه" min="0" step="0.01" autoFocus value={editor.value} disabled={editor.saving} onChange={e=>editor.change(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")editor.cancel()}}/>
        <IconButton type="submit" icon={Check} label="حفظ" disabled={editor.saving}/><IconButton icon={X} label="إلغاء" disabled={editor.saving} onClick={editor.cancel}/>
      </form> : <>{money(agreedAmount(r))}{admin && editor && <IconButton icon={Pencil} label="تعديل السعر" disabled={locked || editor.saving} onClick={()=>editor.start(r)}/>}</>}</td>
      <td data-label="الاستلام والدفع"><fieldset disabled={!!busy || (siblingBusy && !paying)}><PurchasePaymentControl preview purchase={r} role={role} instant={instant || !!r.instant} onSaved={saved} onBusy={setPaying}/></fieldset>
        <small className="ops-tag" data-state={!r.picked_up?"wait":remainingAmount(r)>0?"due":"paid"}>{!r.picked_up?"غير مستلم":remainingAmount(r)>0?"دفعة جزئية":"تم الاستلام"}</small></td>
      <td data-label="المدفوع">{money(paidAmount(r))}</td>
      <td data-label="المتبقي" className={remainingAmount(r)>0?"ops-debt":""}>{money(remainingAmount(r))}</td>
      {admin && <td data-label="التحصيل">{admin && <input type="checkbox" aria-label={"تحصيل "+r.customer_name} checked={!!r.collected} disabled={locked || !eligible(r)} onChange={()=>collect([r])}/>}
        {r.collected?"محصّل":collectibleAmount(r)>0?<span className="ops-await">بانتظار التحصيل {money(collectibleAmount(r))}</span>:"—"}</td>}
      {dates && <td data-label="التاريخ"><bdi>{formatDateTime(r.picked_up_at || (instant ? r.created_at : null))}</bdi></td>}
      {admin && <td data-label="الإجراءات"><button disabled={locked || r.collected || paidAmount(r)>0} onClick={()=>transfer(r)}><ArrowRightLeft/>نقل</button>
        {instant && <IconButton icon={Trash2} label={"حذف "+r.customer_name} disabled={locked || r.picked_up || r.collected} onClick={()=>remove(r)}/>}</td>}
      {admin && <td data-label="مؤكد عبر">{r.picked_up?<PickupReceiptLog purchase={r} showLabel={false}/>:"—"}</td>}
    </tr>
  })}</tbody></table>{!rows.length && <p className="ops-empty">لا توجد مشتريات</p>}</div>
}
