// Optional hand control for the Command Room. Frames are processed in the browser only: never uploaded or stored.
import{useEffect,useRef,useState}from'react';
import{createPortal}from'react-dom';
import{useLocation,useNavigate}from'react-router-dom';
import{lockAdmin,useAdminOpen}from'./adminLock';
import'./handControl.css';
import{dragHand}from'./draggable';
import{pose,createExtra}from'./handExtra';
export const room:{current:Hand|null}={current:null};
export type Hand={wake:()=>void;grab:(x:number,y:number)=>boolean;drag:(dx:number)=>void;drop:(dx:number)=>void;cancel:()=>void};
const BASE='/mediapipe';
function why(e:any){
 if(e?.name==='NotAllowedError'||e?.name==='SecurityError')return'Camera is blocked. Allow camera access for this site in your browser settings, then try again.';
 if(e?.name==='NotFoundError'||e?.name==='OverconstrainedError')return'No camera was found on this device.';
 if(e?.name==='NotReadableError')return'The camera is busy. Close other apps using it, then try again.';
 return'Hand control could not start. Check your connection and try again.';
}
export default function HandHost(){
 const open=useAdminOpen(),path=useLocation().pathname;
 return open&&path.startsWith('/admin')?<HandControl/>:null;
}
function HandControl(){
 const nav=useNavigate(),go=useRef(nav);go.current=nav;
 const[on,setOn]=useState(false),[note,setNote]=useState(''),[awake,setAwake]=useState(false);
 const video=useRef<HTMLVideoElement>(null),dot=useRef<HTMLDivElement>(null),up=useRef(false);
 useEffect(()=>{
  if(!on)return;
  let dead=false,finish=()=>{},frame=0,stream:MediaStream|null=null,model:any=null;
  const stop=(text?:string)=>{dead=true;cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop());if(video.current)video.current.srcObject=null;if(text!==undefined){setNote(text);setOn(false)}};
  const leave=()=>stop(''),hide=()=>{if(document.hidden)stop('Hand control turned off because you left the page.')};
  window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',hide);
  (async()=>{
   if(!navigator.mediaDevices?.getUserMedia){stop('The camera is not available here. It needs a secure (https) page and a supported browser.');return}
   setNote('Loading hand tracking…');
   const{FilesetResolver,HandLandmarker}=await import('@mediapipe/tasks-vision');
   const files=await FilesetResolver.forVisionTasks(BASE+'/wasm');
   const make=(delegate:'GPU'|'CPU')=>HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:BASE+'/hand_landmarker.task',delegate},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.6,minTrackingConfidence:.6});
   model=await make('GPU').catch(()=>make('CPU'));
   if(dead){model.close();return}
   const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:640,height:480},audio:false});
   if(dead){s.getTracks().forEach(t=>t.stop());return}
   stream=s;s.getVideoTracks()[0].onended=()=>stop('The camera stopped. Turn hand control on to try again.');
   const v=video.current!;v.srcObject=s;await v.play();setNote('');

   let x=0,y=0,raw='none',since=0,held='none',last=-1,fist=0,fired=false,drag:{x:number;dx:number}|null=null,button:HTMLButtonElement|null=null,buttonAt=0;
   const drop=()=>{drag=null;button=null;room.current?.cancel()};
   let armed:HTMLElement|null=null,armedAt=0,scrollY0:number|null=null,trail:{t:number;x:number}[]=[],cool=0;
   const disarm=()=>{armed?.classList.remove('handArmed');armed=null};
   // In the Command Room one pinch presses. Elsewhere buttons need two, and risky ones need a real tap.
   const press=(b:HTMLElement)=>{
    if(b.closest('.cmd,.cmdCard,.cmdHand')||b.matches('a[href]')){disarm();b.click();return}
    if(b.matches('.danger')||/delete|remove|sign ?out|log ?out|approve|reject|refund|pay|send|publish/i.test(b.textContent+' '+(b.title||b.ariaLabel||''))){setNote('For safety, tap that button yourself.');return}
    if(armed===b&&performance.now()-armedAt<4000){disarm();setNote('');b.click()}else{disarm();armed=b;armedAt=performance.now();b.classList.add('handArmed');setNote('Pinch it again, or give a thumbs up, to press it.')}
   };
   const under=()=>document.elementFromPoint(x,y)?.closest<HTMLButtonElement>('button,a[href],[role=button]')||null;
   const extra=createExtra({awake:()=>up.current,sleep:()=>{up.current=false;setAwake(false);drop()},note:setNote,go:to=>go.current(to),guide:()=>{const g=document.querySelector<HTMLDetailsElement>('.cmdHand details');if(g)g.open=!g.open}});
   finish=extra.end;
   const tick=()=>{
    if(dead)return;frame=requestAnimationFrame(tick);
    if(v.currentTime===last||v.readyState<2)return;last=v.currentTime;
    const now=performance.now(),hands=model.detectForVideo(v,now).landmarks,l=hands[0],el=dot.current!,ar=v.videoWidth/v.videoHeight;
    if(!l){el.style.opacity='0';if(drag)drop();raw=held='none';fist=0;button=null;return}
    if(extra.two(hands,ar,now)){if(drag)drop();el.style.opacity='0';raw=held='none';fist=0;button=null;return}
    const p=pose(l,ar,held==='pinch');
    if(p!==raw){raw=p;since=now}
    // Mirror the image, and stretch the middle of the frame so screen edges are easy to reach.
    const reach=(n:number,size:number)=>Math.max(0,Math.min(1,(n-.5)*1.5+.5))*size;
    const tx=reach(1-(l[4].x+l[8].x)/2,innerWidth),ty=reach((l[4].y+l[8].y)/2,innerHeight);
    // Freeze the cursor while a pinch is opening or closing, so release does not jump.
    if(!(held==='pinch'&&p!=='pinch')){const first=el.style.opacity!=='1';x=first?tx:x+(tx-x)*.35;y=first?ty:y+(ty-y)*.35}
    el.style.opacity='1';el.style.transform=`translate(${x}px,${y}px)`;el.dataset.pose=p;
    if(up.current&&!drag&&extra.motion(p,x,y,Math.hypot((l[9].x-l[0].x)*ar,l[9].y-l[0].y),now))fist=0;
    // A still fist locks only after 1.5 unbroken seconds.
    if(p==='fist'&&up.current){fist||=now;if(now-fist>=1500&&!fired){fired=true;drop();lockAdmin()}}else{fist=0;if(p!=='fist')fired=false}
    el.style.setProperty('--fist',fist?String(Math.min(1,(now-fist)/1500)):'0');
    if(drag){drag.dx=x-drag.x;room.current?.drag(drag.dx)}
    // Two fingers: move up or down to scroll.
    if(up.current&&held==='two'&&p==='two'){if(scrollY0!==null)window.scrollBy(0,(scrollY0-y)*2.5);scrollY0=y}else scrollY0=null;
    // A fast sideways swipe of an open palm goes back or forward.
    if(up.current&&held==='open'&&p==='open'&&!drag){
     trail=[...trail.filter(q=>now-q.t<400),{t:now,x}];const moved=x-trail[0].x;
     if(Math.abs(moved)>innerWidth*.35&&now>cool){cool=now+1500;trail=[];disarm();go.current(moved<0?-1:1)}
    }else trail=[];
    // Ignore quick accidental movements: a new pose must hold steady (open palm longest).
    if(p===held||now-since<(p==='open'?600:p==='pinch'||p==='two'||p==='fist'||p==='none'?180:p==='yes'||p==='no'?800:900))return;
    const was=held;held=p;
    if(p==='open'&&!up.current){up.current=true;setAwake(true);setNote('');room.current?.wake()}
    if(!up.current)return;
    extra.shape(p);
    if(p==='three')go.current('/admin/command');
    if(p==='yes'){const b=document.querySelector<HTMLElement>('.cmdCard [data-wait]')||armed;if(b&&performance.now()-(Number(b.dataset.wait)||0)>800){disarm();b.click()}}
    if(p==='no'){disarm();setNote('');document.querySelector<HTMLElement>('.cmdCard [data-no], .cmdCard header button')?.click()}
    if(p==='pinch'){
     button=under();buttonAt=now;
     if(button?.closest('.cmdKey')){button.click();button=null;drag={x,dx:0}}
     else if(!button){if(room.current?.grab(x,y))drag={x,dx:0}}
     else if(button.dataset.wait&&now-Number(button.dataset.wait)<800)button=null;
    }else if(was==='pinch'){
     if(p==='fist')drop();
     else if(drag){const d=drag.dx;drag=null;room.current?.drop(d)}
     else if(button&&button===under()&&now-buttonAt>250&&!button.disabled)press(button);
     button=null;
    }
   };
   tick();
  })().catch(e=>{if(!dead)stop(why(e))});
  return()=>{stop();finish();model?.close();up.current=false;setAwake(false);room.current?.cancel();document.querySelector('.handArmed')?.classList.remove('handArmed');window.removeEventListener('pagehide',leave);document.removeEventListener('visibilitychange',hide)};
 },[on]);
 return <div className="cmdHand" ref={dragHand}>
  <button data-grip aria-pressed={on} aria-label={on?'Turn hand control off':'Turn hand control on'} title="Hand control (drag to move)" onClick={()=>{setNote('');setOn(!on)}}>{on?'✋ On':'✋ Off'}</button>
  {note&&<p role="status">{note}</p>}
  {on&&<><p><b>{awake?'Awake':'Show an open palm to start'}</b>. Video stays on this device and is never saved.</p>
   <details><summary>Gestures</summary><ul>{['Open palm: wake','Pinch and let go: press (buttons need two)','Two fingers up or down: scroll','Swipe open palm: back or forward','Three fingers: Command Room','Thumbs up: confirm','Thumbs down: cancel or close','Command Room: pinch an order, drag right','Still fist 1.5 seconds: lock admin','Point: highlight; circle right: reload; circle left: reset filters; flick: top or bottom','Four fingers: Orders','Pinky: Notifications','Call-me: Support','L: Products','Sideways finger gun: Live visitors','Index, middle, pinky: Wallet','Rock: dark mode','OK: mark as read','Flat sideways hand: pause','Fist left or right: previous or next order; up or down: menu','Wave: this guide','Palm pushed forward: freeze','Both palms: Dashboard','Both fists: lock now','Two pinches: zoom or spin','Both L: focus view','Crossed wrists: camera off','Both thumbs up: celebrate','Both thumbs down or clap: close card'].map(t=><li key={t}>{t}</li>)}</ul></details>
   {createPortal(<div className="cmdCursor" ref={dot} aria-hidden="true"/>,document.body)}</>}
  <video ref={video} muted playsInline aria-hidden="true"/>
 </div>
}
