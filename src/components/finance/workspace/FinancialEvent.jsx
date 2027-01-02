import {useRef,useState} from "react";
import {ActionDialog} from "./FinanceActions";
import {sb} from "../../../lib/supabaseClient";
import {formatDateTime} from "../../../lib/dateFormat";
import {formatILS} from "../../../lib/orders";

const titles={activation:"بدء السجل المالي الجديد",expense:"عكس المصروف",correction:"تصحيح المبلغ",payout:"عكس تسليم الأرباح",collection_reverse:"عكس التحصيل"};
export function FinancialAction({kind,id,amount=0,entitlement,refresh}){
  const [open,setOpen]=useState(false);
  const [reason,setReason]=useState("");
  const [value,setValue]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const correction=kind==="correction";
  const activation=kind==="activation";
  const delta=correction?Math.round((amount-Number(value))*100)/100:amount;
  function close(){if(!lock.current){setOpen(false);setReason("");setValue("");setError("")}}
  async function submit(e){
    e.preventDefault();
    if(lock.current)return;
    lock.current=true;setBusy(true);setError("");
    try{
      const {error}=await sb.rpc("finance_action",{p_kind:kind,p_id:id||null,p_expected:delta,p_reason:reason.trim()||null,p_new:correction?Number(value):null});
      if(error)throw error;
      setOpen(false);
      await refresh();
    }catch(err){setError(err.message)}finally{lock.current=false;setBusy(false)}
  }
  return <><button type="button" className="fw-command" onClick={()=>setOpen(true)}>{titles[kind]}</button>
    {open && <ActionDialog title={titles[kind]} close={close}><form onSubmit={submit} className="home-cash-expense-form">
      {activation?<p>سيبدأ السجل من لحظة التأكيد. تبقى الحركات السابقة والأرصدة محفوظة. لا يمكن تكرار هذه الخطوة.</p>:
      <><p>المبلغ الأصلي: {formatILS(entitlement ?? Math.abs(amount))} ₪</p>
      {correction?<label>المبلغ الصحيح<input type="number" min="0.01" step="0.01" required value={value} onChange={e=>setValue(e.target.value)}/></label>:
      <label>سبب التراجع<input required value={reason} onChange={e=>setReason(e.target.value)}/></label>}
      {(!correction||value) && <div className="fa-impact">التغيير في مصاري البيت <b dir="ltr">{delta>0?"+":""}{formatILS(delta)} ₪</b></div>}
      {kind==="collection_reverse" && <p>يعود المبلغ إلى بانتظار التحصيل. تبقى دفعات الزبائن محفوظة.</p>}
      {kind==="payout" && <p>يعود {formatILS(entitlement)} ₪ إلى الأرباح المستحقة.</p>}</>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="fw-command" disabled={busy||(!activation&&!correction&&!reason.trim())||(correction&&(!value||delta===0))}>تأكيد العملية</button>
    </form></ActionDialog>}
  </>;
}

const point=name=>name==="من نقطة الاستلام"?"طولكرم غير":name;
export function Receipt({event,events,refresh}){
  const groups=new Map();
  for(const line of event.details){
    const key=String(line.instant)+line.purchase;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(line);
  }
  const locations=[...new Set(event.details.map(r=>point(r.location)))].join("، ");
  const reversal=events.find(r=>r.kind==="collection_reverse"&&r.target_id===event.id);
  return <details className="fw-event"><summary><strong>تم تحصيل {formatILS(event.amount)} ₪ من {locations}</strong>
    <span>{groups.size} مشتريات · {formatDateTime(event.created_at)} · <bdi>{event.actor_email}</bdi>{reversal?" · معكوس":""}</span></summary>
    <div className="fw-event-detail"><p>قبل التحصيل {formatILS(event.cash_before)} ₪ · بعد التحصيل {formatILS(event.cash_after)} ₪</p>
    {[...groups].map(([key,lines])=>{
      const first=lines[0];
      return <section key={key}><strong>{first.customer} · {first.instant?"استلام فوري":first.order_name||"طلبية"} · {formatILS(lines.reduce((s,l)=>s+Number(l.amount),0))} ₪</strong>
        <p>{point(first.location)} · الاستلام: {first.pickup?formatDateTime(first.pickup):"غير مسجّل"}</p>
        {lines.map(l=><p key={l.payment||key}>{formatILS(l.amount)} ₪ · {l.paid_at?formatDateTime(l.paid_at):"بدون دفعة"} <bdi>{l.payment}</bdi></p>)}</section>;
    })}
    {reversal?<p>{reversal.reason} · {formatDateTime(reversal.created_at)} · {reversal.actor_email}</p>:
      refresh && event.details.every(l=>l.payment) && <FinancialAction kind="collection_reverse" id={event.id} amount={-Number(event.amount)} refresh={refresh}/>}
    </div></details>;
}
