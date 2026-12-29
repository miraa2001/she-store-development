import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Images, ListChecks, NotebookPen, ShoppingBag, X, LoaderCircle } from "lucide-react";
import { PURCHASE_CATEGORIES } from "../../lib/purchaseCategories";

const steps = [["التفاصيل", ShoppingBag], ["الروابط", NotebookPen], ["الصور", Images], ["المراجعة", ListChecks]];

function Review({ state, previews, onPreview }) {
  const links = state.links.map(link => link.trim()).filter(Boolean);
  const categories = PURCHASE_CATEGORIES.filter(item => state.purchaseCategories?.includes(item.value));
  return <div className="pc-review">
    <div className="pc-person"><ShoppingBag/><div><strong>{state.customerName || "لم يتم اختيار زبون"}</strong>
      <small>{state.pickupPoint || "مكان الاستلام غير محدد"} · {state.qty} قطعة</small></div></div>
    <div className="pc-prices">{[["السعر الأصلي",state.price],["المتفق عليه",state.paidPrice]].map(([key,value]) =>
      <div key={key}>{key}<bdi dir="ltr">{value === "" ? "—" : value + " ₪"}</bdi></div>)}</div>
    {categories.length > 0 && <div>{categories.map(item => item.label).join(" · ")}</div>}
    {state.note && <p>{state.note}</p>}
    {links.map((url,i) => <bdi key={i} dir="ltr">{url}</bdi>)}
    {!!previews.length && <div className="pc-thumbs">{previews.map((img,i) =>
      <button type="button" key={img.key} onClick={() => onPreview(previews,i)}><img src={img.url} alt={"الصورة "+(i+1)}/></button>)}</div>}
  </div>;
}

export default function PurchaseComposer({add,state,details,notes,images,previews,onPreview,onSubmit,onClose,saving,analyzing,ai,progress,error,nested}) {
  const [step,go] = useState(0);
  const box = useRef(null);
  const busy = saving || analyzing;
  const final = !add || step === steps.length-1;
  useEffect(() => {
    const previous = document.activeElement;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current.focus();
    return () => {
      document.body.style.overflow = old;
      previous?.focus({preventScroll:true});
    };
  }, []);
  function key(e) {
    if (nested) return;
    if (e.key === "Escape" && !busy) onClose();
    if (e.key !== "Tab") return;
    const items = [...box.current.querySelectorAll("button:enabled,input:enabled,select:enabled,textarea:enabled")].filter(el => el.getClientRects().length);
    if (!items.length) return;
    if (e.shiftKey && (e.target === items[0] || e.target === box.current)) {
      e.preventDefault(); items.at(-1).focus();
    } else if (!e.shiftKey && e.target === items.at(-1)) {
      e.preventDefault(); items[0].focus();
    }
  }
  return <div ref={box} className="pc-window" role="dialog" aria-modal="true" aria-labelledby="pc-title"
    tabIndex={-1} onKeyDown={key} inert={nested ? "" : undefined}>
    <div className="pc-head"><h2 id="pc-title">{add ? "إضافة مشترى" : "تعديل المشترى"}</h2>
      <button type="button" aria-label="إغلاق" disabled={busy} onClick={onClose}><X size={18}/></button></div>
    {add && <nav className="pc-steps" aria-label="خطوات الإضافة">
      {steps.map(([name,Icon],i) => <button type="button" key={name} disabled={busy} aria-current={i===step ? "step" : undefined}
        className={i<=step ? "pc-on" : ""} onClick={() => go(i)}><Icon size={16}/>{name}</button>)}
    </nav>}
    <form noValidate={add} onSubmit={e => {
      e.preventDefault();
      if (busy || nested) return;
      if (!final) go(step+1);
      else onSubmit(e);
    }}>
      <div className="pc-scroll" key={step}>
        {add ? [details, notes, images, <Review state={state} previews={previews} onPreview={onPreview}/>][step] :
          <>{details}<hr/>{notes}<hr/>{images}</>}
      </div>
      <div className="pc-bottom">
        {ai.text && <div role="status" className={ai.isError ? "pc-error" : "pc-status"}>{ai.text}</div>}
        {progress && <div role="status">{progress}</div>}
        {error && <div role="alert" className="pc-error">{error}</div>}
        <div className="pc-actions">
          <button type="button" disabled={busy} onClick={step ? () => go(step-1) : onClose}>
            {step > 0 && <ArrowRight size={16}/>}{step ? "السابق" : "إلغاء"}</button>
          <button type="submit" disabled={busy}>{saving ? "جارٍ الحفظ..." : final ? "حفظ" : "التالي"}
            {busy ? <LoaderCircle className="pc-spin" size={17}/> : final ? <Check size={17}/> : <ArrowLeft size={17}/>}</button>
        </div>
      </div>
    </form>
  </div>;
}
