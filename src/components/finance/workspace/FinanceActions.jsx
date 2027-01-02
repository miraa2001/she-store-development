import { ConfirmationContext, useReview } from "./ActionConfirmation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Wallet, Check } from "lucide-react";
import HomeCashPanel from "../HomeCashPanel";
import ProfitDistributionPanel from "../ProfitDistributionPanel";
import { OrderFinanceRow } from "../OrderFinanceTable";
import OrderLifecycleDialog from "../../orders/OrderLifecycleDialog";
import { formatILS, getOrderProfitFields, updateOrderProfitSettings } from "../../../lib/orders";
import { calculateOrderFinanceProfit, parseFinanceAmount } from "../../../lib/finance";
import { calculateProfitShares } from "../../../lib/profits";
import "./finance-actions.css";

const parties = ["home","rahaf","mira"];
const names = ["البيت","رهف","ميرا"];
const titles = { expense:"تسجيل مصروف", payout:"تسليم أرباح", reverse:"إلغاء مصروف", costs:"تكاليف الطلبية", settings:"توزيع الأرباح" };

export function ActionDialog({ title, close, children }) {
  const ref = useRef(null);
  const {review,confirm,answer}=useReview();
  const back=()=>review ? answer(false) : close();
  useEffect(()=>{
    const dialog = ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(<dialog className="fa-dialog" ref={ref} dir="rtl" aria-label={title}
    onCancel={e=>{e.preventDefault();back();}}>
    <header><Wallet size={20}/><h2>{title}</h2><button type="button" aria-label="إغلاق" onClick={back}><X size={18}/></button></header>
    <ConfirmationContext.Provider value={confirm}>
      <div className="fa-body" hidden={!!review}>{children}</div>
      {review && <div className="fa-body" role="alert">
        <strong style={{whiteSpace:"pre-line"}}>{review}</strong>
        <footer><button onClick={back}>مراجعة</button><button onClick={()=>answer(true)}>تأكيد العملية</button></footer>
      </div>}
    </ConfirmationContext.Provider>
  </dialog>,document.body);
}

function estimate(order, fields, net) {
  try {
    const profit = net ?? Math.max(0, calculateOrderFinanceProfit(order.sales, order.postal, order.spending, order.misc) - parseFinanceAmount(String(fields.marketingFee)));
    const percentages = parties.map(key=>fields[key+"ProfitPercent"]);
    const deductions = parties.map(key=>parseFinanceAmount(String(fields[key+"ProfitDeduction"] ?? 0)));
    if (percentages.some(x=>!Number.isFinite(Number(x)) || x==="" || x==null || Number(x)<0 || Number(x)>100) ||
        percentages.reduce((sum,x)=>sum+Math.round(Number(x)*100),0)!==10000) return null;
    return calculateProfitShares(profit,percentages,deductions);
  } catch { return null; }
}

export function Shares({ order, fields, net }) {
  const amounts = net===null ? null : estimate(order,fields,net);
  return <div className="fa-shares">
    <strong>الطرف</strong><strong>المسجّل</strong><strong>التقدير بعد الخصم</strong>
    {parties.map((key,i)=><div key={key}>
      <span>{names[i]}</span><bdi>{order.accrual?.[key+"_profit"] == null ? "—" : formatILS(order.accrual[key+"_profit"])+" ₪"}</bdi>
      <bdi>{amounts ? formatILS(amounts[i])+" ₪" : "—"}</bdi>
    </div>)}
  </div>;
}

export function DistributionFields({ fields, change, busy, submit, order }) {
  const members={reem:"ريم",rawand:"روند",mama:"ماما"};
  const auto=fields.personalTotals || {};
  const home=fields.household;
  const homeSum=home && Object.keys(members).reduce((s,k)=>s+Number(home[k]?.manual||0)+Number(auto[k]||0),0);
  const total = parties.reduce((sum,key)=>sum+Number(fields[key+"ProfitPercent"] || 0),0);
  return <form onSubmit={e=>{e.preventDefault();submit();}}>
    <fieldset disabled={busy}>
      {parties.map((key,i)=><div key={key} className="fa-pair">
        {["ProfitPercent","ProfitDeduction"].map((suffix,j)=>j && home && key==="home" ? <strong key={suffix}>مخصومات البيت {formatILS(homeSum)} ₪</strong> : <label key={suffix}>
          {j ? "مخصومات" : "نسبة"} {names[i]} {j ? "(₪)" : "(%)"}
          <input type="number" min="0" max={j?undefined:100} step="0.01" inputMode="decimal"
            value={j && auto[key] ? Math.round((Number(fields[key+suffix])-Number(auto[key]))*100)/100:fields[key+suffix]}
            onChange={e=>change(key+suffix,j && auto[key]?Math.round((Number(e.target.value)+Number(auto[key]))*100)/100:e.target.value)} />
          {!!j && <small>يدوي · شخصي {auto[key]||0} · المجموع {fields[key+suffix]} ₪</small>}
        </label>)}
      </div>)}
      {home && <fieldset><legend>توزيع البيت من إجمالي ربح الطلبية</legend>
        {Object.entries(members).map(([k,name])=><div key={k} className="fa-pair">
          {["pct","manual"].map(field=><label key={field}>{name} · {field==="pct"?"نسبة (%)":"مخصومات يدوية (₪)"}
            <input type="number" step="0.01" min="0" required max={field==="pct"?100:undefined}
              value={home[k]?.[field]??(field==="pct"?"":0)}
              onChange={e=>change("household",{...home,[k]:{...home[k],[field]:e.target.value}})}/>
            {field==="manual"&&<small>شخصي {auto[k]||0} · المجموع {formatILS(Number(auto[k]||0)+Number(home[k]?.manual||0))} ₪</small>}
          </label>)}
        </div>)}
        <small>المجموع {formatILS(Object.keys(members).reduce((s,k)=>s+Number(home[k]?.pct||0),0))}% / {fields.homeProfitPercent}%</small>
      </fieldset>}
      <label>التسويق (₪)<input type="number" min="0" step="0.01" value={fields.marketingFee} onChange={e=>change("marketingFee",e.target.value)}/></label>
    </fieldset>
    <div className="fa-impact">مجموع النسب <b>{formatILS(total)}% / 100%</b></div>
    {order ? <Shares order={order} fields={home?{...fields,homeProfitDeduction:homeSum}:fields}/> : <p>تُخصم رسوم التسويق قبل توزيع الربح، ثم تُخصم مخصومات كل طرف من حصته حتى لو أصبحت سالبة.</p>}
    <button type="submit" disabled={busy}><Check size={17}/>{busy?"جاري الحفظ…":"حفظ التوزيع"}</button>
  </form>;
}

function Settings({ order, done, lock }) {
  const [fields,setFields]=useState(()=>getOrderProfitFields(order));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function save(){
    if (busy) return;
    setBusy(true);lock(true);
    try {
      await updateOrderProfitSettings(order.id,fields);
      done("تم حفظ توزيع الأرباح");
    } catch(e){setError(e.message || "تعذر الحفظ");}
    finally {setBusy(false);lock(false);}
  }
  return <>
    {error && <p role="alert">{error}</p>}
    <p>الحفظ يغيّر إعدادات التوزيع. التقدير ليس استحقاقاً مسجّلاً، وقد تتغيّر الحصص عند تحديث الطلبية.</p>
    <DistributionFields fields={fields} busy={busy} change={(key,value)=>setFields({...fields,[key]:value})} submit={save} order={order}/>
  </>;
}

export default function FinanceActions({ action, close, done }) {
  const { type, order } = action;
  const [busy,lock]=useState(false);
  const lifecycleStage = order?.placed_at_pickup ? "at_pickup" : order?.arrived ? "arrived" : order?.purchase_stage || "preparing";
  return <ActionDialog title={titles[type] || titles.costs} close={()=>{if(!busy)close();}}>
    {order && <strong><bdi>{order.order_name}</bdi></strong>}
    {type==="stageCosts" ? <OrderLifecycleDialog embedded editCosts includeMisc order={{...order,name:order.order_name,
       giftCardAmount:order.gift_card_amount,additionalSpendingAmount:order.additional_spending_amount,
       postalFee:order.postal,legacyPostalFee:order.legacy_postal_fee,postalFeeSource:order.postal_fee_source,
       legacySpending:order.legacy_spent_amount,miscDeduction:order.misc}}
       currentStage={lifecycleStage} nextStage={lifecycleStage} close={close}
       onDone={()=>done("تم حفظ تكاليف الطلب وتسجيل التصحيحات.")} /> :
    type==="payout" ? <ProfitDistributionPanel action={action} onDone={done} lock={lock}/> :
     type==="settings" ? <Settings order={order} done={done} lock={lock}/> :
     type==="costs" ? <OrderFinanceRow order={{id:order.id,name:order.order_name,spent:order.spending,postalFee:order.postal,miscDeduction:order.misc,marketingFee:order.marketing,purchaseValue:order.sales}}
       postalFeeAvailable={Object.hasOwn(order,"postal_fee")} miscDeductionAvailable={Object.hasOwn(order,"misc_deduction")}
       onSaved={()=>done("تم حفظ التكاليف")} lock={lock}
       dialog={({profit,marketingFee})=><>
         <div className="fa-impact">الربح المقدّر بعد التسويق <b>{profit===null?"—":formatILS(Math.max(0,profit-marketingFee))+" ₪"}</b></div>
         <Shares order={order} fields={getOrderProfitFields(order)} net={profit===null ? null : Math.max(0,profit-marketingFee)} />
       </>}/> : <HomeCashPanel action={action} onDone={done} lock={lock}/>}
  </ActionDialog>;
}
