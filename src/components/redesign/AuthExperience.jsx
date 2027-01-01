import { previewRoute, hashSearch } from "../../lib/previewRoute";
import { ArrowLeft, Eye, EyeOff, UserRound, LockKeyhole, LoaderCircle, Check } from "lucide-react";
import logo from "../../assets/She Store Logo - Upscaled.png";
import "./auth-experience.css";

function Brand({ home=false }){
  return <div className="gate-art">
    <svg viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path fill="#612354" d="M-60 670Q220 310 665 170V875H-60Z"/>
      <path fill="#79356c" d="M-30 780Q220 416 664 210V850H-30Z"/>
      <path fill="#521640" d="M-30 810Q340 580 664 180V900H-30Z"/>
      <g fill="none" stroke="#e6b3c6" strokeWidth="1.2" opacity=".66">
        <path d="M-35 685Q270 376 677 165M-35 692Q270 383 677 172M-40 800Q310 576 664 150"/>
        <path d="M-20 92Q192 70 226 -35M-20 101Q196 77 234 -35"/>
      </g>
    </svg>
    {home ? <a href={previewRoute("#/", hashSearch())} aria-label="الصفحة الرئيسية"><img src={logo} alt="She Store"/></a> : <img src={logo} alt="She Store"/>}
  </div>;
}

export function WelcomeScreen({onContinue}){
  return <main dir="rtl" className="she-gate gate-welcome"><Brand/>
    <section><small>منصّة إدارة المتجر</small><h1>أهلاً بكِ في<br/><bdi>She Store</bdi></h1>
      <p>طلبياتكِ، مستلماتكِ وأرباحكِ في مكان واحد.</p>
      <button className="gate-submit" onClick={onContinue}>تسجيل الدخول <ArrowLeft/></button>
    </section>
  </main>;
}

export function LoginScreen({username,setUsername,password,setPassword,rememberMe,toggleRemember,showPassword,setShowPassword,error,loading,success,handleLogin}){
  const busy=loading||success;
  return <main dir="rtl" className="she-gate"><Brand home/>
    <section><small><bdi>She Store</bdi> · إدارة المتجر</small>
      <h1>تسجيل الدخول</h1>
      <form onSubmit={e=>{e.preventDefault();handleLogin();}}>
        <label htmlFor="gate-user">اسم المستخدم أو البريد الإلكتروني</label>
        <div className="gate-field"><UserRound/><input dir="ltr" id="gate-user" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} disabled={busy}/></div>
        <label htmlFor="gate-pass">كلمة المرور</label>
        <div className="gate-field"><LockKeyhole/><input dir="ltr" id="gate-pass" type={showPassword?"text":"password"} autoComplete="current-password" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/>
          <button type="button" aria-label={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff/>:<Eye/>}</button>
        </div>
        <label className="gate-remember"><input type="checkbox" checked={rememberMe} onChange={toggleRemember}/>تذكّرني</label>
        {error && <div role="alert">{error.startsWith("Please enter")?"أدخلي اسم المستخدم وكلمة المرور":error.startsWith("This account")?"هذا الحساب معطّل.":<bdi>{error}</bdi>}</div>}
        <button className="gate-submit" type="submit" disabled={busy}>
          {success?<><Check/>تم تسجيل الدخول</>:loading?<><LoaderCircle/>جاري الدخول…</>:<>دخول <ArrowLeft/></>}
        </button>
      </form>
    </section>
  </main>;
}

export function BrandedLoader({label}){
  return <div className="she-wait" dir="rtl" role="status">
    <img src={logo} alt="She Store"/><span/>{label || "جاري التحميل…"}
  </div>;
}
