import{useCallback,useEffect,useRef,useState}from'react';
import{createPortal}from'react-dom';
import*as THREE from'three';
import{supabase}from'./supabase';
import{nextFor}from'./AdminServiceShop';
import{stepUp}from'./core/api';
import{room,type Hand}from'./handControl';
import{lockAdmin}from'./adminLock';
import'./commandRoom.css';

type Kind='orders'|'service_orders'|'service_requests'|'manga_orders';
type Order={key:string;kind:Kind;row:any;no:string;type:string;status:string;customer:string;items:string[];total:string};
const KINDS:Kind[]=['orders','service_orders','service_requests','manga_orders'];
const nice=(s:string)=>(s||'pending').replace(/_/g,' ');
const usd=(n:any)=>n==null?'—':'$'+Number(n).toFixed(2);
const colour=(s:string)=>/cancel|reject|declin|fail/.test(s)?'#ff6b63':/done|complet|delivered/.test(s)?'#7f978d':/ready|deliver|driver|ship/.test(s)?'#52d7ff':/progress|prepar|process|china|cambodia/.test(s)?'#f5c451':/^paid/.test(s)?'#34e89e':'#c79bff';
const still=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function CommandRoom({onStatus}:{onStatus:(row:any,status:string,marksPaid:boolean)=>Promise<string|null>}){
 const[list,setList]=useState<Order[]>([]),[statuses,setStatuses]=useState<any[]>([]),[sel,setSel]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const[locked,setLocked]=useState(false);
 const host=useRef<HTMLDivElement>(null),data=useRef<Order[]>([]),lock=useRef(locked);
 const pick=useRef<(x:number,y:number)=>string>(()=>''),pulse=useRef(0),asked=useRef(0);
 const[dx,setDx]=useState(0),[choosing,setChoosing]=useState(false),[pending,setPending]=useState('');
 useEffect(()=>{setDx(0);setChoosing(false);setPending('')},[sel]);
 data.current=list;lock.current=locked;

 const load=useCallback(async()=>{
  if(lock.current)return;
  const res=await Promise.all(KINDS.map(k=>supabase.from(k).select('*').order('created_at',{ascending:false}).limit(30)));
  const rows=res.map(r=>r.data||[]);
  const failed=KINDS.filter((_,i)=>res[i].error);
  const users=[...new Set(rows.flat().map((r:any)=>r.user_id).filter(Boolean))];
  const ids=rows[0].map((r:any)=>r.id);
  const[p,it,st,sn]=await Promise.all([
   supabase.from('profiles').select('user_id,name,email').in('user_id',users),
   supabase.from('order_items').select('order_id,product_id,product_name,quantity').in('order_id',ids),
   supabase.from('order_statuses').select('*'),
   supabase.from('products').select('id').eq('store_page','snacks')]);
  if(lock.current)return;
  const snacks=new Set((sn.data||[]).map((x:any)=>x.id));
  const out:Order[]=[];
  rows.forEach((rs,i)=>rs.forEach((r:any)=>{
   const kind=KINDS[i],u=(p.data||[]).find((x:any)=>x.user_id===r.user_id);
   const mine=(it.data||[]).filter((x:any)=>x.order_id===r.id);
   out.push({key:kind+r.id,kind,row:{...r,isSnack:mine.some((x:any)=>snacks.has(x.product_id))},
    no:'#'+(r.order_number||String(r.id).slice(0,6)),
    type:kind==='orders'?'Order':kind==='manga_orders'?'Manga':kind==='service_requests'?'Request':r.service_key==='cd'?'CD':'Service',
    status:r.status||r.payment_status||'pending',
    customer:u?.name||r.name||u?.email||r.contact||'Customer',
    items:kind==='orders'?mine.map((x:any)=>`${x.product_name} × ${x.quantity}`):kind==='manga_orders'?(Array.isArray(r.items)?r.items:[]).map((x:any)=>`${x.title} Vol ${x.vol_no}`):[`${r.label_en||r.service_label||r.service||r.service_key||'Service'}${r.quantity?' × '+r.quantity:''}`,r.details||r.customer_note].filter(Boolean),
    total:kind==='manga_orders'?Number(r.total_khr||0).toLocaleString('en-US')+' ៛':kind==='service_requests'?'No total':usd(r.total)});
  }));
  setStatuses(st.data||[]);setList(out);
  if(failed.length)setMsg('Could not load: '+failed.map(nice).join(', '));
 },[]);

 useEffect(()=>{
  if(locked){setList([]);setSel('');return}
  load();
  let ch=supabase.channel('command-room');
  KINDS.forEach(table=>{ch=ch.on('postgres_changes',{event:'*',schema:'public',table},()=>{load()})});
  ch.subscribe();
  const t=window.setInterval(()=>{if(!document.hidden)load()},30000);
  return()=>{window.clearInterval(t);supabase.removeChannel(ch)};
 },[locked,load]);

 useEffect(()=>{
  const el=host.current!;let renderer:any;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true})}catch{setMsg('3D is not available on this device. Use the order list.');return}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));el.appendChild(renderer.domElement);
  const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(45,1,.1,100);cam.position.set(0,3.2,10);cam.lookAt(0,0,0);
  const made:any[]=[];const keep=<T,>(x:T)=>{made.push(x);return x};
  const ball=(r:number,d:number,o:any)=>{const m=new THREE.Mesh(keep(new THREE.IcosahedronGeometry(r,d)),keep(new THREE.MeshBasicMaterial({transparent:true,...o})));scene.add(m);return m};
  const core=ball(1.5,4,{color:'#0a3d2a'}),wire=ball(1.53,3,{color:'#34e89e',wireframe:true,opacity:.45}),halo=ball(1.85,4,{color:'#34e89e',opacity:.09,side:THREE.BackSide,blending:THREE.AdditiveBlending});
  const dot=keep(new THREE.SphereGeometry(.14,12,12)),hit=keep(new THREE.SphereGeometry(.38,8,8)),hidden=keep(new THREE.MeshBasicMaterial({visible:false}));
  const glow=(o:any)=>keep(new THREE.MeshBasicMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,...o}));
  const rings=[0,1,2].map(i=>{const m=new THREE.Mesh(keep(new THREE.TorusGeometry(1,.004,6,128)),glow({color:['#34e89e','#52d7ff','#c79bff'][i],opacity:.55}));m.rotation.x=Math.PI/2-Math.atan((i-1)*.22);scene.add(m);return m});
  const pts=keep(new THREE.BufferGeometry());pts.setAttribute('position',new THREE.Float32BufferAttribute(Array.from({length:1800},()=>(Math.random()-.5)*40),3));
  const stars=new THREE.Points(pts,keep(new THREE.PointsMaterial({color:'#9dffd0',size:.05,transparent:true,opacity:.7})));scene.add(stars);
  const orbs=new Map<string,any>();let first=true,open=lock.current?0:1,frame=0;
  const reduce=still(),clock=new THREE.Clock();let spin=0;
  const turn=(e:Event)=>{spin+=(e as CustomEvent).detail*8};window.addEventListener('yn-hand-spin',turn);
  const draw=()=>{
   const dt=Math.min(clock.getDelta(),.05);if(!reduce)spin+=dt;
   open+=((lock.current?0:1)-open)*(reduce?1:Math.min(1,dt*4));
   const now=data.current,seen=new Set(now.map(o=>o.key));
   now.forEach((o,i)=>{
    let m=orbs.get(o.key);
    if(!m){m=new THREE.Mesh(dot,new THREE.MeshBasicMaterial());const h=new THREE.Mesh(hit,hidden);m.add(h);m.userData={key:o.key,fall:first||reduce?0:1};scene.add(m);orbs.set(o.key,m)}
    m.material.color.set(colour(o.status));
    const ring=i%3,r=(2.5+ring*.65)*open,a=i*2.4+spin*(.22-ring*.05),f=m.userData.fall=Math.max(0,m.userData.fall-dt*.6);
    m.position.set(Math.cos(a)*r+f*f*6,Math.sin(a)*r*(ring-1)*.22+f*f*7,Math.sin(a)*r);
    m.scale.set(1,1,1).multiplyScalar(open*(1+f*1.5));
   });
   if(now.length)first=false;
   orbs.forEach((m,k)=>{if(!seen.has(k)){scene.remove(m);m.material.dispose();orbs.delete(k)}});
   rings.forEach((m,i)=>{const r=Math.max(.001,(2.5+i*.65)*open);m.scale.set(r,r*Math.hypot(1,(i-1)*.22),r)});stars.rotation.y=spin*.02;
   wire.rotation.y=spin*.15;core.rotation.y=spin*.1;pulse.current=Math.max(0,pulse.current-dt);halo.scale.setScalar(1+(1-open)*.25+pulse.current*.3);
   renderer.render(scene,cam);frame=requestAnimationFrame(draw);
  };
  const size=()=>{const w=el.clientWidth,h=el.clientHeight;renderer.setSize(w,h);cam.aspect=w/h;cam.fov=w<h?62:45;cam.updateProjectionMatrix()};
  const ro=new ResizeObserver(size);ro.observe(el);size();draw();
  pick.current=(x,y)=>{const b=el.getBoundingClientRect();if(x<b.left||x>b.right||y<b.top||y>b.bottom)return'';const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((x-b.left)/b.width*2-1,-(y-b.top)/b.height*2+1),cam);const h=ray.intersectObjects([...orbs.values()],true)[0];return h?h.object.userData.key||h.object.parent!.userData.key:''};
  const tap=(e:MouseEvent)=>{const k=pick.current(e.clientX,e.clientY);if(k&&!lock.current)setSel(k)};
  el.addEventListener('click',tap);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('yn-hand-spin',turn);ro.disconnect();el.removeEventListener('click',tap);orbs.forEach(m=>m.material.dispose());made.forEach(x=>x.dispose());renderer.dispose();renderer.domElement.remove()};
 },[]);

 const setLock=(v:boolean)=>{lock.current=v;sessionStorage.setItem('yn-cmd-locked',v?'1':'0');setLocked(v);setMsg('')};
 async function passkey(){setBusy(true);setMsg('');try{await stepUp('security');setLock(false)}catch(e:any){setMsg(e?.message||'Face ID was not accepted.')}setBusy(false)}

 const o=list.find(x=>x.key===sel);
 async function change(status:string){
  if(!o)return;const patch:any={status};
  if(o.kind==='service_orders'&&status==='cancelled'){const why=window.prompt('Reason for cancelling?')?.trim();if(!why)return;patch.cancel_reason=why}
  setBusy(true);setMsg('');
  const error=o.kind==='orders'?await onStatus(o.row,status,!!statuses.find(s=>s.name===status)?.marks_paid):(await supabase.from(o.kind).update(patch).eq('id',o.row.id)).error?.message;
  setMsg(error||`${o.no} is now ${nice(status)}.`);await load();setBusy(false);
 }
 const choices=!o?[]:o.kind==='orders'?statuses.filter(s=>s.name===o.status||(o.row.isSnack?!/china|cambodia/.test(s.name):!/driver/.test(s.name))).map(s=>s.name)
  :o.kind==='service_requests'?['new','in_progress','done','declined']
  :o.kind==='service_orders'?[...(o.row.payment_status==='paid'&&o.status!=='cancelled'?nextFor(o.row):[]),...(o.status!=='cancelled'?['cancelled']:[])]:[];

 const label=(s:string)=>statuses.find(x=>x.name===s&&o?.kind==='orders')?.label||nice(s);
 const next=o?choices.filter(s=>s!==o.status):[];
 const hand:Hand={
  wake:()=>{pulse.current=1;load()},
  grab:(x,y)=>{
   const card=document.elementFromPoint(x,y)?.closest('.cmdCard');if(card)return!pending&&!choosing;
   const key=pick.current(x,y);if(key)setSel(key);return!!key},
  drag:d=>setDx(Math.max(0,d)),
  drop:d=>{setDx(0);if(d>Math.min(140,innerWidth*.2))setChoosing(true)},
  cancel:()=>setDx(0)};

 room.current=hand;
 useEffect(()=>()=>{room.current=null},[]);

 return <div className={'cmd'+(locked?' cmdLocked':'')}>
  <div className="cmdStage" ref={host} aria-label="Store planet with orbiting orders"/>
  {locked?<div className="cmdUnlock"><h2>Room locked</h2><button disabled={busy} onClick={passkey}>Unlock with Face ID</button></div>
  :<><button className="cmdLock" onClick={lockAdmin}>Lock room</button>
   <ul className="cmdKey">{list.map(x=><li key={x.key}><button onClick={()=>setSel(x.key)}><i style={{background:colour(x.status)}}/><b>{x.type} {x.no}</b><span>{nice(x.status)}</span></button></li>)}{!list.length&&<li>No orders to show yet.</li>}</ul></>}
  <div className="cmdHud">{([['Waiting',/new|pending|paid/],['Working',/progress|prepar|process|china|cambodia/],['Moving',/ready|deliver|driver|ship/]] as const).map(([n,re])=><p key={n}><b>{list.filter(x=>re.test(x.status)&&!/await|unpaid|delivered/.test(x.status)).length}</b>{n}</p>)}</div>
  <p className="cmdMsg" role="status">{msg}</p>
  {o&&!locked&&createPortal(<div className={'cmdCard'+(choosing?' cmdChoosing':'')} style={dx?{transform:`translateX(${dx}px) rotate(${Math.min(dx/40,5)}deg)`}:undefined} role="dialog" aria-label={o.type+' '+o.no}>
   <header><h2>{o.type} {o.no}</h2><button aria-label="Close" onClick={()=>setSel('')}>✕</button></header>
   <p><b>{o.customer}</b></p><ul>{o.items.map((t,i)=><li key={i}>{t}</li>)}</ul><p>Total: <b>{o.total}</b></p><p>Status: <b style={{color:colour(o.status)}}>{nice(o.status)}</b></p>
   {pending&&next.includes(pending)?<><p>Change {o.no} from <b>{nice(o.status)}</b> to <b>{label(pending)}</b>?</p>
    <div><button data-wait={asked.current} key="yes" disabled={busy} onClick={()=>{const s=pending;setPending('');setChoosing(false);change(s)}}>Confirm and save</button><button data-no key="no" onClick={()=>setPending('')}>Back</button></div></>
   :<>{choosing&&next.length>0&&<p><b>Choose the next status</b></p>}
    <div>{next.map(s=><button key={s} disabled={busy} onClick={e=>{asked.current=performance.now();if(choosing||!e.nativeEvent.isTrusted)setPending(s);else change(s)}}>{label(s)}</button>)}{choosing&&<button onClick={()=>setChoosing(false)}>Cancel</button>}</div></>}
   {o.kind==='manga_orders'&&<p>Older manga orders are view only, as on the Manga page.</p>}{msg&&<p role="status">{msg}</p>}
  </div>,document.body)}
 </div>
}
