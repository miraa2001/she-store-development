import {useRef, useState} from "react";
import {ActionDialog} from "./FinanceActions";
import {sb} from "../../../lib/supabaseClient";
import {formatDateTime} from "../../../lib/dateFormat";
import {formatILS} from "../../../lib/orders";
import {cents} from "../../../lib/financeWorkspaceModel.mjs";

const labels={family_loan:"دين عائلي جديد", family_return:"تسديد دين", family_reverse:"عكس حركة دين"};
const money=value=>formatILS(value/100)+" ₪";

export default function FamilyLoans({data,refresh}) {
  const [action,setAction]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const lock=useRef(false);
  const groups=new Map();
  for(const row of data.timeline){
    if(!row.family_loan_id) continue;
    if(!groups.has(row.family_loan_id)) groups.set(row.family_loan_id,[]);
    groups.get(row.family_loan_id).push(row);
  }
  const loans=Array.from(groups.values(),rows=>({
    rows, loan:rows.find(r=>r.kind==="family_loan"),
    owed:-rows.reduce((sum,r)=>sum+cents(r.amount),0),
    reversed:new Set(rows.map(r=>r.reverses_id).filter(Boolean))
  }));
  const reversing=action?.kind==="family_reverse";
  const lending=action?.kind==="family_loan";
  const value=Number(action?.value);
  const amount=value>0 && value<=999999999999.99 ? cents(value) : 0;
  const delta=reversing?-cents(action.row.amount):lending?-amount:amount;
  function open(kind,row,owed=0){
    setError("");
    setAction({kind,row,owed,id:crypto.randomUUID(),name:"",note:"",
      value:kind==="family_reverse"?String(Math.abs(row.amount)):""});
  }
  async function save(event){
    event.preventDefault();
    if(lock.current) return;
    lock.current=true;
    setBusy(true);
    setError("");
    try{
      const result=await sb.rpc("family_cash",{p_request:action.id,p_kind:action.kind,
        p_target:action.row?.id??null,p_name:action.name,p_amount:Number(action.value),p_note:action.note});
      if(result.error) throw result.error;
      if(result.data!==action.id) throw new Error("تعذّر تأكيد الحفظ، راجعي السجل");
      setAction(null);
      await refresh();
    }catch(e){setError(e.message);}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="fw-panel">
    <h2>ديون العائلة</h2>
    <div className="fa-impact">المتبقي على العائلة <b>{money(loans.reduce((n,l)=>n+l.owed,0))}</b></div>
    <div className="fa-impact">مصاري البيت <bdi dir="ltr">{formatILS(data.cash)} ₪</bdi></div>
    <button className="fw-command" onClick={()=>open("family_loan")}>دين عائلي جديد</button>
    {!loans.length && <p>ما في ديون مسجّلة</p>}
    {loans.map(({rows,loan,owed,reversed})=>loan&&<details className="fw-event" key={loan.id}>
      <summary><strong>{loan.customer_name}</strong><span>{formatDateTime(loan.created_at)}</span>
        <span>الدين {money(-cents(loan.amount))}</span>
        <b>{reversed.has(loan.id)?"ملغي":owed?"المتبقي "+money(owed):"مسدّد"}</b></summary>
      <div className="fw-event-detail">
        {owed>0&&<button className="fw-command" onClick={()=>open("family_return",loan,owed)}>تسديد دين</button>}
        {rows.map(r=><div key={r.id}>
          <p>{labels[r.kind]} · <bdi dir="ltr">{formatILS(r.amount)} ₪</bdi> · {formatDateTime(r.created_at)} · {r.actor_email} · {r.note}</p>
          {reversed.has(r.id)?<small>تم العكس</small>:r.kind!=="family_reverse"&&(r!==loan||owed===-cents(loan.amount))&&
            <button className="fw-command" onClick={()=>open("family_reverse",r,owed)}>عكس حركة دين</button>}
        </div>)}
      </div>
    </details>)}
    {action&&<ActionDialog title={labels[action.kind]} close={()=>{if(!lock.current)setAction(null)}}>
      <form className="home-cash-expense-form" onSubmit={save}>
        {lending?<label>اسم المستلف<input required maxLength={120} disabled={busy} value={action.name} onChange={e=>setAction({...action,name:e.target.value})}/></label>:
          <strong>{action.row.customer_name} · المتبقي {money(action.owed)}</strong>}
        {!reversing&&<label>المبلغ (₪)<input type="number" required min="0.01" step="0.01" max={lending?undefined:action.owed/100}
          disabled={busy} value={action.value} onChange={e=>setAction({...action,value:e.target.value})}/></label>}
        {!reversing&&!lending&&<button type="button" className="fw-command" disabled={busy} onClick={()=>setAction({...action,value:String(action.owed/100)})}>تسديد كامل المتبقي</button>}
        <label>{reversing?"سبب التراجع":"ملاحظات"}<input required={reversing} disabled={busy} value={action.note} onChange={e=>setAction({...action,note:e.target.value})}/></label>
        <div className="fa-impact">مصاري البيت <bdi dir="ltr">{delta>0?"+":""}{money(delta)}</bdi></div>
        <div className="fa-impact">الدين بعد العملية <b>{money(action.owed-delta)}</b></div>
        {error&&<p role="alert">{error}</p>}
        <button className="fw-command" disabled={busy||!amount||(lending&&!action.name.trim())||(reversing&&!action.note.trim())}>{busy?"جاري الحفظ…":"تأكيد العملية"}</button>
      </form>
    </ActionDialog>}
  </section>;
}
