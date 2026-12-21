// Optional hand control for the Command Room. Frames are processed in the browser only: never uploaded or stored.
import{useEffect,useRef,useState}from'react';
import{createPortal}from'react-dom';
export type Hand={wake:()=>void;lock:()=>void;grab:(x:number,y:number)=>boolean;drag:(dx:number)=>void;drop:(dx:number)=>void;cancel:()=>void};
type Pt={x:number;y:number;z:number};
const BASE='/mediapipe';
function pose(l:Pt[],ar:number,pinching:boolean){
 const d=(a:number,b:number)=>Math.hypot((l[a].x-l[b].x)*ar,l[a].y-l[b].y),s=d(0,9)||1,tips=[8,12,16,20];
 if(tips.every(t=>d(0,t)<d(0,t-2))&&d(0,8)<s*1.2)return'fist';
 if(d(4,8)/s<(pinching?.5:.3))return'pinch';
 return tips.every(t=>d(0,t)>d(0,t-2)*1.15)?'open':'none';
}
function why(e:any){
 if(e?.name==='NotAllowedError'||e?.name==='SecurityError')return'Camera is blocked. Allow camera access for this site in your browser settings, then try again.';
 if(e?.name==='NotFoundError'||e?.name==='OverconstrainedError')return'No camera was found on this device.';
 if(e?.name==='NotReadableError')return'The camera is busy. Close other apps using it, then try again.';
 return'Hand control could not start. Check your connection and try again.';
}
export default function HandControl({hand,locked}:{hand:Hand;locked:boolean}){
 const[on,setOn]=useState(false),[note,setNote]=useState(''),[awake,setAwake]=useState(false);
 const video=useRef<HTMLVideoElement>(null),dot=useRef<HTMLDivElement>(null),api=useRef(hand),lk=useRef(locked),up=useRef(false);
 api.current=hand;lk.current=locked;
 useEffect(()=>{if(locked){up.current=false;setAwake(false)}},[locked]);
 useEffect(()=>{
  if(!on)return;
  let dead=false,frame=0,stream:MediaStream|null=null,model:any=null;
  const stop=(text?:string)=>{dead=true;cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop());if(video.current)video.current.srcObject=null;if(text!==undefined){setNote(text);setOn(false)}};
  const leave=()=>stop(''),hide=()=>{if(document.hidden)stop('Hand control turned off because you left the page.')};
  window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',hide);
  (async()=>{
   if(!navigator.mediaDevices?.getUserMedia){stop('The camera is not available here. It needs a secure (https) page and a supported browser.');return}
   setNote('Loading hand tracking…');
   const{FilesetResolver,HandLandmarker}=await import('@mediapipe/tasks-vision');
   const files=await FilesetResolver.forVisionTasks(BASE+'/wasm');
   const make=(delegate:'GPU'|'CPU')=>HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:BASE+'/hand_landmarker.task',delegate},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.6,minTrackingConfidence:.6});
   model=await make('GPU').catch(()=>make('CPU'));
   if(dead){model.close();return}
   const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:640,height:480},audio:false});
   if(dead){s.getTracks().forEach(t=>t.stop());return}
   stream=s;s.getVideoTracks()[0].onended=()=>stop('The camera stopped. Turn hand control on to try again.');
   const v=video.current!;v.srcObject=s;await v.play();setNote('');

   let x=0,y=0,raw='none',since=0,held='none',last=-1,fist=0,fired=false,drag:{x:number;dx:number}|null=null,button:HTMLButtonElement|null=null,buttonAt=0;
   const drop=()=>{drag=null;button=null;api.current.cancel()};
   const under=()=>document.elementFromPoint(x,y)?.closest<HTMLButtonElement>('.cmdCard button,.cmdKey button')||null;
   const tick=()=>{
    if(dead)return;frame=requestAnimationFrame(tick);
    if(v.currentTime===last||v.readyState<2)return;last=v.currentTime;
    const now=performance.now(),l=model.detectForVideo(v,now).landmarks[0],el=dot.current!;
    if(!l){el.style.opacity='0';if(drag)drop();raw=held='none';fist=0;button=null;return}
    const p=pose(l,v.videoWidth/v.videoHeight,held==='pinch');
    if(p!==raw){raw=p;since=now}
    // Mirror the image, and stretch the middle of the frame so screen edges are easy to reach.
    const reach=(n:number,size:number)=>Math.max(0,Math.min(1,(n-.5)*1.5+.5))*size;
    const tx=reach(1-(l[4].x+l[8].x)/2,innerWidth),ty=reach((l[4].y+l[8].y)/2,innerHeight);
    // Freeze the cursor while a pinch is opening or closing, so release does not jump.
    if(!(held==='pinch'&&p!=='pinch')){const first=el.style.opacity!=='1';x=first?tx:x+(tx-x)*.35;y=first?ty:y+(ty-y)*.35}
    el.style.opacity='1';el.style.transform=`translate(${x}px,${y}px)`;el.dataset.pose=p;
    // A fist locks only after 1.5 unbroken seconds.
    if(p==='fist'&&up.current&&!lk.current){fist||=now;if(now-fist>=1500&&!fired){fired=true;drop();api.current.lock()}}else{fist=0;if(p!=='fist')fired=false}
    el.style.setProperty('--fist',fist?String(Math.min(1,(now-fist)/1500)):'0');
    if(drag){drag.dx=x-drag.x;api.current.drag(drag.dx)}
    // Ignore quick accidental movements: a new pose must hold steady (open palm longest).
    if(p===held||now-since<(p==='open'?600:180))return;
    const was=held;held=p;
    if(p==='open'&&!up.current){
     if(lk.current)setNote('The room is locked. Tap “Unlock with Face ID”; a gesture cannot unlock it.');
     else{up.current=true;setAwake(true);setNote('');api.current.wake()}
    }
    if(!up.current||lk.current)return;
    if(p==='pinch'){
     button=under();buttonAt=now;
     if(!button?.closest('.cmdCard')){const key=!!button;button?.click();button=null;if(key||api.current.grab(x,y))drag={x,dx:0}}
     else if(button.dataset.wait&&now-Number(button.dataset.wait)<800)button=null;
    }else if(was==='pinch'){
     if(p==='fist')drop();
     else if(drag){const d=drag.dx;drag=null;api.current.drop(d)}
     else if(button&&button===under()&&now-buttonAt>250&&!button.disabled)button.click();
     button=null;
    }
   };
   tick();
  })().catch(e=>{if(!dead)stop(why(e))});
  return()=>{stop();model?.close();up.current=false;setAwake(false);api.current.cancel();window.removeEventListener('pagehide',leave);document.removeEventListener('visibilitychange',hide)};
 },[on]);
 return <div className="cmdHand">
  <button aria-pressed={on} onClick={()=>{setNote('');setOn(!on)}}>{on?'Turn hand control off':'Turn hand control on'}</button>
  {note&&<p role="status">{note}</p>}
  {on&&<><p><b>{awake?'Awake':'Show an open palm to start'}</b>. Video stays on this device and is never saved.</p>
   <ul><li>Open palm: wake the room</li><li>Pinch an order: open its card</li><li>Keep pinching, move right, let go: choose a status</li><li>Pinch a button, then let go: press it</li><li>Hold a fist 1.5 seconds: lock admin</li></ul>
   {createPortal(<div className="cmdCursor" ref={dot} aria-hidden="true"/>,document.body)}</>}
  <video ref={video} muted playsInline aria-hidden="true"/>
 </div>
}
