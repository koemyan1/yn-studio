// Screen lock for the admin pages. It hides them on this browser; server rules still protect the data.
import{useEffect,useState}from'react';
import{supabase}from'./supabase';
import{stepUp}from'./core/api';
import{Turnstile,turnstileEnabled}from'./turnstile';
import'./adminLock.css';
import{dragLock}from'./draggable';
const KEY='yn-admin-locked',SEEN='yn-admin-seen',IDLE=10*60000,EVT='yn-admin-lock';
export const lockAdmin=()=>{localStorage.setItem(KEY,'1');window.dispatchEvent(new Event(EVT))};
const stale=()=>localStorage.getItem(KEY)==='1'||Date.now()-Number(localStorage.getItem(SEEN)||Date.now())>IDLE;
let count=0;const subs=new Set<()=>void>();
export function useAdminOpen(){const[v,set]=useState(count>0);useEffect(()=>{const f=()=>set(count>0);subs.add(f);f();return()=>{subs.delete(f)}},[]);return v}
export default function AdminLock({children}:{children:React.ReactNode}){
 const[locked,setLocked]=useState(stale),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[pw,setPw]=useState(''),[captcha,setCaptcha]=useState(''),[tries,setTries]=useState(0);
 useEffect(()=>{
  const sync=()=>setLocked(localStorage.getItem(KEY)==='1');
  window.addEventListener(EVT,sync);window.addEventListener('storage',sync);
  return()=>{window.removeEventListener(EVT,sync);window.removeEventListener('storage',sync)}
 },[]);
 useEffect(()=>{
  if(locked){localStorage.setItem(KEY,'1');return}
  const touch=()=>{if(stale())lockAdmin();else localStorage.setItem(SEEN,String(Date.now()))};
  touch();
  const events=['pointerdown','keydown','scroll'];events.forEach(e=>window.addEventListener(e,touch,{passive:true}));
  const t=window.setInterval(()=>{if(stale())lockAdmin()},15000);
  return()=>{window.clearInterval(t);events.forEach(e=>window.removeEventListener(e,touch))}
 },[locked]);
 useEffect(()=>{if(locked)return;count++;subs.forEach(f=>f());return()=>{count--;subs.forEach(f=>f())}},[locked]);
 const open=()=>{localStorage.removeItem(KEY);localStorage.setItem(SEEN,String(Date.now()));setPw('');setMsg('');setLocked(false)};
 async function passkey(){
  setBusy(true);setMsg('');
  try{await stepUp('security');open()}catch(e:any){setMsg((e?.message||'The scan did not work.')+' You can use your password instead.')}
  setBusy(false);
 }
 async function password(e:React.FormEvent){
  e.preventDefault();setBusy(true);setMsg('');
  const email=(await supabase.auth.getUser()).data.user?.email;
  const{error}=email?await supabase.auth.signInWithPassword({email,password:pw,options:{captchaToken:captcha||undefined}}):{error:new Error('Sign out and sign in again.')};
  if(error){setMsg(error.message);setTries(n=>n+1)}else open();
  setBusy(false);
 }
 async function signOut(){await supabase.auth.signOut();localStorage.removeItem(KEY);localStorage.removeItem(SEEN);location.assign('/login')}
 if(!locked)return <>{children}<button ref={dragLock} data-grip className="alockButton" aria-label="Lock admin" title="Lock admin (drag to move)" onClick={lockAdmin}>🔒</button></>;
 return <div className={'alock'+(busy?' alockBusy':'')}>
  <div className="alockRing" aria-hidden="true"><i/><i/><i/><img src="/yn-logo.png" alt=""/></div>
  <h1>Admin locked</h1>
  <button className="alockMain" disabled={busy} onClick={passkey}>{busy?'Checking…':'Unlock with passkey'}</button>
  <small>Face ID, fingerprint or device PIN</small>
  <form onSubmit={password}>
   <input type="password" autoComplete="current-password" placeholder="Or your password" aria-label="Password" value={pw} onChange={e=>setPw(e.target.value)} required/>
   <button disabled={busy||(turnstileEnabled&&!captcha)}>Unlock</button>
  </form>
  <Turnstile onToken={setCaptcha} resetKey={tries}/>
  <p role="alert">{msg}</p>
  <button className="alockLink" onClick={signOut}>Sign out</button>
 </div>
}
