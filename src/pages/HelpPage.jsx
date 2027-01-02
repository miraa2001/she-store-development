import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { ArrowRight, ArrowUpLeft, Boxes, CircleHelp, ChevronLeft, ClipboardList, History, PackageCheck, Search, ShoppingBag, Split, Wallet, X } from "lucide-react";
import { useAuthProfile } from "../hooks/useAuthProfile";
import { getRoleLandingHref } from "../lib/navigation";
import { previewRoute } from "../lib/previewRoute";
import SessionLoader from "../components/common/SessionLoader";
import { articles, groups, normalize } from "./helpArticles";
import "./help.css";

const icons=[ClipboardList,ShoppingBag,Split,PackageCheck,Wallet,History,Boxes,CircleHelp];
const faq=["missing","partial","balance","activate","blocked","retry"];
function suggestions(from) {
  const [path,query]=from.split("?");
  const params=new URLSearchParams(query);
  const key=params.get("view")||params.get("tab")||path;
  return ({profits:["balance","payout","shares"],timeline:["history","correct","activate"],
    orders:["cost","shares","post"],collections:["receipt","uncollect","debt"],
    "/collections":["receipt","collect","uncollect"],unassigned:["labels","compare","split"],
    customers:["customers","whatsapp","purchase"],instant:["instant","partial","collect"],
    abandoned:["restore","resell","abandon"]})[key] ||
    (path==="/finance"?["cash","cost","balance"]:path==="/orders"?["create","stages","purchase"]:["pickup","partial","collect"]);
}

export default function HelpPage(){
  const {profile}=useAuthProfile();
  const {article}=useParams();
  const {state,search}=useLocation();
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState(null);
  const words=normalize(query).split(/\s+/).filter(Boolean);
  useEffect(()=>{window.scrollTo(0,0);},[article]);
  const url=path=>previewRoute(path,search);
  if(profile.loading) return <SessionLoader/>;
  if(!profile.authenticated || profile.role!=="rahaf") return <Navigate replace to={url(profile.authenticated?getRoleLandingHref(profile.role).slice(1):"/login")}/>;
  const from=/^\/(orders|finance|pickup-dashboard|homepickup|pickuppoint|collections)(\?|$)/.test(state?.from) ? state.from : url("/orders");
  const current=articles.find(a=>a.id===article);
  const index=current?.index??category;
  const results=articles.filter(a=>words.every(w=>normalize([a.title,a.category,...a.steps].join(" ")).includes(w)));
  function filter(value){
    setQuery(value);

    setCategory(null);
  }
  const home=()=>{filter("");setCategory(null);};
  const root=<Link state={state} onClick={home} to={url("/help")}>مركز المساعدة</Link>;
  function highlight(value){
    return value.split(/(\s+)/).map((part,i)=>words.some(w=>normalize(part).includes(w))?<mark key={i}>{part}</mark>:part);
  }
  function item(a){
    const Icon=icons[a.index];
    const snippet=!current && words.length && a.steps.find(s=>words.some(w=>normalize(s).includes(w)));
    return <Link className="hc-item" state={state} key={a.id} to={url("/help/"+a.id)}>
      <Icon/><span>{highlight(a.title)}{snippet?<small>{highlight(snippet)}</small>:null}</span><ChevronLeft/></Link>;
  }
  const guide=a=><><ol>{a.steps.map(s=><li key={s}>{s}</li>)}</ol>
    <Link className="hc-action" to={url(a.to)}>افتحي {a.to.startsWith("/finance")?"المالية":a.to.startsWith("/orders")?"الطلبيات":"لوحة الاستلام"}<ArrowUpLeft/></Link></>;
  return <div dir="rtl" className="hc">
    <header><nav><Link to={from}><ArrowRight/> رجوع</Link><i/> {root}
      {index!==null&&<><ChevronLeft/><Link to={url("/help")} state={state} onClick={()=>{filter("");setCategory(index)}}>{groups[index][0]}</Link></>}
    </nav></header>
    <main>{current?<><article><h1>{current.title}</h1>{guide(current)}</article>
      <h2>مواضيع قريبة</h2>{articles.filter(a=>a.index===index&&a!==current).slice(0,3).map(item)}
    </>:<>
      <section><h1>مرحباً رهف، كيف يمكننا مساعدتك؟</h1>
        <label><Search/><input aria-label="بحث في المساعدة" placeholder="ابحثي عن موضوع أو سؤال..." value={query} onChange={e=>filter(e.target.value)}/>
        {query&&<button aria-label="مسح البحث" onClick={home}><X/></button>}</label>
      </section>
      {words.length||index!==null?<><h2 aria-live="polite">{words.length?"نتائج البحث ("+results.length+")":groups[index][0]}</h2>
        {!results.length&&<p>ما لقينا نتائج. جرّبي كلمة زي «تحصيل» أو «دفعة».</p>}
        {results.filter(a=>index===null||a.index===index).map(item)}</>:<>
        <h2>مقترحات إلك</h2><div className="hc-suggest">{suggestions(from).map(id=>item(articles.find(a=>a.id===id)))}</div>
        <h2>تصفّحي حسب الموضوع</h2><div className="hc-grid">{groups.map(([title,,rows],i)=>{
          const Icon=icons[i];
          return <button key={title} onClick={()=>{setCategory(i);window.scrollTo(0,0)}}><Icon/><strong>{title}</strong><small>{rows.length} مواضيع</small></button>;
        })}</div>
        <h2>أسئلة شائعة</h2>{faq.map(id=>{const a=articles.find(x=>x.id===id);return <details key={id}><summary>{a.title}</summary>{guide(a)}</details>})}
      </>}
    </>}</main>
  </div>;
}
