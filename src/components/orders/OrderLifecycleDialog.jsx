import { useEffect, useMemo, useState } from "react";
import { ActionDialog } from "../finance/workspace/FinanceActions";
import { formatILS, transitionOrderLifecycle } from "../../lib/orders";
import { sb } from "../../lib/supabaseClient";
import "./order-lifecycle.css";

const labels = { preparing: "يتم تجهيزه", waiting: "يتم الانتظار", arrived: "وصل", at_pickup: "في نقطة الاستلام" };
const rank = { preparing: 0, waiting: 1, arrived: 2, at_pickup: 3 };
const amount = (value) => value == null ? "" : String(Number(value));

export default function OrderLifecycleDialog({ order, currentStage, nextStage, editCosts = false, includeMisc = false, embedded = false, close, onDone }) {
  const [giftCard, setGiftCard] = useState(amount(order.giftCardAmount));
  const [additional, setAdditional] = useState(amount(order.additionalSpendingAmount));
  const [postal, setPostal] = useState(amount((Number(order.postalFee || 0) - Number(order.legacyPostalFee || 0)).toFixed(2)));
  const [source, setSource] = useState(order.postalFeeSource || "home");
  const [misc, setMisc] = useState(amount(order.miscDeduction));
  const [reason,setReason]=useState("");
  const [reverse, setReverse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(false);
  const [sourceChangeConfirmed, setSourceChangeConfirmed] = useState(false);
  const supplierTotal = useMemo(() => Number(giftCard || 0) + Number(additional || 0), [giftCard, additional]);
  const editing = nextStage === currentStage;
  const isSupplier = nextStage === "waiting";
  const isPostal = nextStage === "arrived" || nextStage === "at_pickup";
  const showSupplier = !Number(order.legacySpending) && (isSupplier || (editCosts && order.giftCardAmount != null && order.additionalSpendingAmount != null));
  const showPostal = !Number(order.legacyPostalFee) && isPostal;
  const showMisc = includeMisc;
  const movesBack = (rank[nextStage] ?? 0) < (rank[currentStage] ?? 0);

  useEffect(() => {
    let alive = true;
    sb.from("order_stage_cost_events").select("id,stage,event_type,gift_card_amount,additional_spending_amount,amount_delta,payment_source,created_at,actor_email")
      .eq("order_id", order.id).order("created_at", { ascending: false }).limit(20)
      .then(({ data, error: queryError }) => {
        if (!alive) return;
        if (queryError) setHistoryError(true);
        else setHistory(data || []);
      });
    return () => { alive = false; };
  }, [order.id]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const numeric = (value) => value === "" || !Number.isFinite(Number(value)) || Number(value) < 0;
    if (showSupplier && (numeric(giftCard) || numeric(additional))) return setError("أدخلي مبلغًا صالحًا للجيفت كارد والمصروف الإضافي.");
    if (showPostal && (numeric(postal) || !["home", "card"].includes(source))) return setError("أدخلي رسوم البريد واختاري مصدر الدفع.");
    if (showMisc && numeric(misc)) return setError("أدخلي مبلغ خربشات صالحًا.");
    if (showPostal && order.postalFeeSource && order.postalFeeSource !== source && !sourceChangeConfirmed) {
      return setError("أكدي عكس مصدر رسوم البريد السابق وإعادة تسجيل المبلغ من المصدر الجديد.");
    }
    setError("");
    setBusy(true);
    try {
      const result = await transitionOrderLifecycle({
        orderId: order.id,
        requestId: crypto.randomUUID(),
        nextStage,
        giftCard: showSupplier ? Number(giftCard) : null,
        additionalSpending: showSupplier ? Number(additional) : null,
        postalFee: showPostal ? Number(postal) : null,
        postalSource: showPostal ? source : null,
        reverseCosts: reverse, reason: reason.trim(),
        confirmSourceChange: showPostal && !!order.postalFeeSource && order.postalFeeSource !== source
        ,editCosts,
        miscDeduction: showMisc ? Number(misc) : undefined
      });
      onDone(result);
    } catch (cause) {
      setError(cause?.message || "تعذر حفظ المرحلة والتكاليف.");
    } finally {
      setBusy(false);
    }
  }

  const title = isSupplier ? "تكلفة شراء الطلب من SHEIN" : isPostal ? "تسجيل رسوم البريد" : "تغيير مرحلة الطلب";
  const content = <>
    <form className="order-lifecycle-form" dir="rtl" onSubmit={submit}>
      <strong>{labels[nextStage] || labels.preparing} · <bdi>{order.name}</bdi></strong>
      {Number(order.legacySpending)>0 && <p>مصروف سابق محفوظ: {formatILS(order.legacySpending)} ₪</p>}
      {Number(order.legacyPostalFee)>0 && <p>رسوم بريد سابقة محفوظة: {formatILS(order.legacyPostalFee)} ₪</p>}
      {showSupplier && <>
        <label>جيفت كارد (₪)<input autoFocus inputMode="decimal" type="number" min="0" step="0.01" value={giftCard} onChange={e => setGiftCard(e.target.value)} required /></label>
        <label>مصروف إضافي (₪)<input inputMode="decimal" type="number" min="0" step="0.01" value={additional} onChange={e => setAdditional(e.target.value)} required /></label>
        <p className="fa-impact">إجمالي المصروف على البطاقة <b>{formatILS(supplierTotal)} ₪</b></p>
        {Number(order.legacySpending || 0) > 0 && <p>المصروف المسجل سابقًا ({formatILS(order.legacySpending)} ₪) محفوظ كما هو؛ لم يُفترض له تقسيم بين الجيفت كارد والمصروف الإضافي.</p>}
      </>}
      {showPostal && <>
        <label>رسوم البريد (₪)<input autoFocus inputMode="decimal" type="number" min="0" step="0.01" value={postal} onChange={e => setPostal(e.target.value)} required /></label>
        <label>مصدر الدفع<select value={source} onChange={e => setSource(e.target.value)}><option value="home">مصاري البيت</option><option value="card">البطاقة</option></select></label>
        {order.postalFeeSource && order.postalFeeSource !== source && <label className="order-stage-confirm-source">
          <input type="checkbox" checked={sourceChangeConfirmed} onChange={e => setSourceChangeConfirmed(e.target.checked)} />
          أؤكد عكس المصدر السابق وإعادة تسجيل رسوم البريد من المصدر الجديد.
        </label>}
        <p className="fa-impact">رسوم البريد تُخصم من ربح الطلب. {source === "home" ? "وسيُخصم المبلغ من مصاري البيت." : "ولا تؤثر على مصاري البيت."}</p>
      </>}
      {showMisc && <label>خربشات (₪)<input inputMode="decimal" type="number" min="0" step="0.01" value={misc} onChange={e => setMisc(e.target.value)} required /></label>}
      {movesBack && <fieldset className="order-stage-reversal">
        <legend>ماذا نفعل بالمصروف المرتبط بالمراحل السابقة؟</legend>
        <label><input type="radio" checked={!reverse} onChange={() => setReverse(false)} /> الاحتفاظ به وإعادة استخدامه عند الرجوع للمرحلة</label>
        <label><input type="radio" checked={reverse} onChange={() => setReverse(true)} /> عكس المصروف المرتبط بالمراحل التي أرجع عنها</label>
      </fieldset>}
      {error && <p role="alert">{error}</p>}
      {(reverse || (showPostal && order.postalFeeSource && order.postalFeeSource!==source)) && <>
        <label>سبب التراجع<input required value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <p>التغيير في مصاري البيت: <bdi>{formatILS((order.postalFeeSource==="home"?Number(order.postalFee):0)-(showPostal && source==="home"?Number(postal):0))} ₪</bdi></p>
      </>}
      <button type="submit" disabled={busy}>{busy ? "جارٍ الحفظ…" : editing ? "حفظ التكاليف" : "تأكيد المرحلة والتكاليف"}</button>
    </form>
    <section className="order-stage-history" aria-label="سجل تكاليف الطلب">
      <h3>سجل تكاليف المراحل</h3>
      {historyError ? <p>تعذر تحميل سجل التكاليف.</p> : history.length ? history.map(item => <div key={item.id}>
        <span>{labels[item.stage] || item.stage} · {item.event_type === "reversed" ? "عكس" : item.event_type === "corrected" ? "تصحيح" : "تسجيل"}</span>
        <bdi>{formatILS(item.amount_delta)} ₪</bdi><small>{new Date(item.created_at).toLocaleString("ar-EG")}</small>
      </div>) : <p>لا توجد عمليات تكاليف مسجلة.</p>}
    </section>
  </>;
  return embedded ? content : <ActionDialog title={title} close={() => !busy && close()}>{content}</ActionDialog>;
}
