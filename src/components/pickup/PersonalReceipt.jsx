import {useState,useRef} from "react";
import {ActionDialog} from "../finance/workspace/FinanceActions";
import {sb} from "../../lib/supabaseClient";
import {agreedAmount} from "../../lib/payments";
import PickupAnimatedCheckbox from "../common/PickupAnimatedCheckbox";

export default function PersonalReceipt({purchase,onSaved,onBusy}){
  const [show,setShow]=useState(false);
  const [values,setValues]=useState({profit:"",cash:"",bank:""});
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const request=useRef(null);
  const labels={profit:"خصم من الأرباح",cash:"نقدي",bank:"تحويل بنكي"};
  const total=agreedAmount(purchase);
  const left=Math.round(total*100)-Object.values(values).reduce((n,v)=>n+Math.round(Number(v)*100),0);
  async function submit(e){
    e.preventDefault();
    if(busy||left!==0)return;
    request.current ||= crypto.randomUUID();
    setBusy(true);onBusy?.(true);setError("");
    try{
      const {data,error}=await sb.rpc("settle_personal",{p_request:request.current,p_purchase:purchase.id,p_owner:purchase.personal_owner,
        p_profit:Number(values.profit),p_cash:Number(values.cash),p_bank:Number(values.bank)});
      if(error) throw error;
      setShow(false);
      await onSaved?.(data);
    }catch(err){setError(err.message)}finally{setBusy(false);onBusy?.(false)}
  }
  return <div className="purchase-payment-control">
    <PickupAnimatedCheckbox checked={purchase.picked_up} disabled={busy||purchase.picked_up} ariaLabel="تسوية مشترى شخصي" onChange={()=>setShow(true)}/>
    <b>شخصي</b>
    {show&&<ActionDialog title={"تسوية مشترى شخصي · "+purchase.customer_name} close={()=>!busy&&setShow(false)}>
      <form className="home-cash-expense-form" onSubmit={submit}>
        <strong>المتفق عليه {total} ₪</strong>
        {Object.entries(labels).map(([key,label])=><label key={key}>{label} (₪)
          <input disabled={busy} type="number" min="0" max={total} step="0.01" placeholder="0" value={values[key]}
            onChange={e=>setValues({...values,[key]:e.target.value})}/>
        </label>)}
        <p>المتبقي {left/100} ₪ · بانتظار التحصيل {Number(values.cash)} ₪</p>
        <p>تأكدي إنّ الخصم مش مسجّل يدويًا. التسوية نهائية، والتحويل البنكي ما بدخل مصاري البيت.</p>
        {error&&<p role="alert">{error}</p>}
        <button className="fw-command" disabled={busy||left!==0}>تأكيد الاستلام والتسوية</button>
      </form>
    </ActionDialog>}
  </div>;
}
