// Extra hand shapes, one-hand movements and two-hand gestures. Gesture numbers match the list in the guide.
import{lockAdmin}from'./adminLock';
export type Pt={x:number;y:number;z:number};
const dist=(a:Pt,b:Pt,ar:number)=>Math.hypot((a.x-b.x)*ar,a.y-b.y);
export function pose(l:Pt[],ar:number,pinching:boolean){
 const d=(a:number,b:number)=>dist(l[a],l[b],ar),s=d(0,9)||1,tips=[8,12,16,20];
 const curled=tips.every(t=>d(0,t)<d(0,t-2)),ups=tips.map(t=>d(0,t)>d(0,t-2)*1.15),mask=ups.map(Number).join(''),thumb=d(4,5)>s*.7;
 if(curled&&thumb&&Math.abs(l[4].y-l[5].y)>s*.6)return l[4].y<l[5].y?'yes':'no';
 if(curled&&d(0,8)<s*1.2)return'fist';
 if(d(4,8)/s<(pinching?.5:.3))return mask.slice(1)==='111'?'ok':'pinch';
 const sideways=(t:number)=>Math.abs(l[t].x-l[t-3].x)*ar>Math.abs(l[t].y-l[t-3].y);
 if(mask==='1111')return Math.abs(l[9].x-l[0].x)*ar>Math.abs(l[9].y-l[0].y)?'flat':d(4,9)<s*.6?'four':'open';
 if(mask==='1000')return thumb?(sideways(8)?'gun':'ell'):'point';
 if(mask==='0001')return thumb?'call':'pinky';
 return({'1001':'rock','1101':'w','1100':'two','1110':'three'} as Record<string,string>)[mask]||'none';
}
type Ctx={awake:()=>boolean;sleep:()=>void;note:(t:string)=>void;go:(to:string)=>void;guide:()=>void};
const el=(q:string)=>document.querySelector<HTMLElement>(q);
const byText=(re:RegExp)=>[...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>!b.closest('.cmdHand')&&re.test((b.textContent||'').trim()));
export function createExtra(c:Ctx){
 let trail:{t:number;x:number;y:number;s:number;p:string}[]=[],cool=0,lit:Element|null=null,two='',since=0,done=false,start={d:1,a:0,z:1},gap:{t:number;d:number}[]=[],zoom=1;
 const light=(n:Element|null)=>{if(n===lit)return;lit?.classList.remove('handLit');lit=n;n?.classList.add('handLit')};
 const order=(step:number)=>{const all=[...document.querySelectorAll<HTMLElement>('.cmdKey button')];if(!all.length){c.note('Open the Command Room to move between orders.');return}const title=el('.cmdCard h2')?.textContent;const i=all.findIndex(b=>b.querySelector('b')?.textContent===title);all[i<0?0:(i+step+all.length)%all.length].click()};
 const effect=(cls:string)=>{const n=document.createElement('div');n.className=cls;n.textContent='✦ ✧ ★ ✧ ✦';document.body.appendChild(n);setTimeout(()=>n.remove(),1600)};
 return{
  // 2-9: a shape held still.
  shape(p:string){
   const page:Record<string,string>={four:'/admin/orders',pinky:'/admin/notifications',call:'/admin/support',ell:'/admin/products',gun:'/admin/live',w:'/admin/wallet'};
   if(page[p])c.go(page[p]);
   if(p==='rock')el('.adminTop button[title$="mode"]')?.click();
   if(p==='ok'){const b=byText(/mark.*read/i);if(b)b.click();else c.note('Nothing to mark as read here.')}
   if(p==='flat'){c.sleep();c.note('Paused. Show an open palm to resume.')}
  },
  // 1 and 11-20. Returns true while a fist is moving, so it does not count towards locking.
  motion(p:string,x:number,y:number,size:number,now:number){
   light(p==='point'?document.elementFromPoint(x,y)?.closest('button,a[href],li,.tr')||null:null);
   trail=[...trail.filter(q=>now-q.t<1500&&q.p===p),{t:now,x,y,s:size,p}];
   const past=trail.find(q=>now-q.t<450)!,dx=x-past.x,dy=y-past.y,moving=p==='fist'&&Math.hypot(dx,dy)>40;
   if(now<cool)return moving;
   const hit=()=>{cool=now+1500;trail=[]};
   if(p==='fist'){
    if(Math.abs(dx)>innerWidth*.25){hit();order(dx<0?-1:1)}
    else if(Math.abs(dy)>innerHeight*.25){hit();el(dy<0?'.adminMenuBtn':'.adminClose')?.click()}
   }else if(p==='point'){
    if(Math.abs(dy)>innerHeight*.3&&Math.abs(dx)<innerWidth*.12){hit();window.scrollTo({top:dy<0?0:document.body.scrollHeight,behavior:'smooth'})}
    else if(trail.length>12){
     const cx=trail.reduce((a,q)=>a+q.x,0)/trail.length,cy=trail.reduce((a,q)=>a+q.y,0)/trail.length;let turn=0;
     for(let i=1;i<trail.length;i++){const a=trail[i-1],b=trail[i];if(Math.hypot(b.x-cx,b.y-cy)<30)continue;const d=Math.atan2(b.y-cy,b.x-cx)-Math.atan2(a.y-cy,a.x-cx);turn+=Math.atan2(Math.sin(d),Math.cos(d))}
     if(turn>5.5){hit();location.reload()}else if(turn<-5.5){hit();const b=byText(/^(reset|clear|all)\b/i);if(b)b.click();else c.note('No filters to reset here.')}
    }
   }else if(p==='open'){
    let turns=0,dir=0,from=trail[0].x;
    for(const q of trail){const m=q.x-from;if(Math.abs(m)>innerWidth*.05){if(Math.sign(m)!==dir){turns++;dir=Math.sign(m)}from=q.x}}
    if(turns>=4){hit();c.guide()}
    else if(size>past.s*1.4){hit();c.sleep();c.note('Frozen. Show an open palm to resume.')}
   }
   return moving;
  },
  // 31-40. Returns true whenever two hands are in view, which switches one-hand gestures off.
  two(hands:Pt[][],ar:number,now:number){
   if(hands.length<2){two='';gap=[];return false}
   light(null);
   if(!c.awake())return true;
   const[a,b]=hands,pa=pose(a,ar,two==='pinch'),pb=pose(b,ar,two==='pinch');
   const d=dist(a[9],b[9],ar),ang=Math.atan2(a[9].y-b[9].y,(a[9].x-b[9].x)*ar);
   gap=[...gap.filter(q=>now-q.t<500),{t:now,d}];
   const open=(p:string)=>p==='open'||p==='four';
   let p=pa===pb?pa:'none';
   if(open(pa)&&open(pb))p=dist(a[0],b[0],ar)<.18?'cross':d<.22&&gap[0].d>.45?'clap':'open';
   if(pa==='ell'&&pb==='ell'||pa==='gun'&&pb==='gun'||pa==='ell'&&pb==='gun'||pa==='gun'&&pb==='ell')p='frame';
   if(p!==two&&!(two==='clap'&&p==='open')){two=p;since=now;done=false;start={d:d||.1,a:ang,z:zoom};return true}
   if(p==='pinch'){
    // 33-35: spread or close to zoom, turn to spin the planet.
    if(now-since>300){zoom=Math.max(.8,Math.min(1.5,start.z*d/start.d));const box=el('.adminContent');if(box)box.style.zoom=String(zoom);
     const turned=Math.atan2(Math.sin(ang-start.a),Math.cos(ang-start.a));if(Math.abs(turned)>.15)window.dispatchEvent(new CustomEvent('yn-hand-spin',{detail:-turned*.06}))}
    return true;
   }
   const hold:Record<string,number>={clap:0,fist:600,cross:900,open:1200,frame:900,yes:800,no:800};
   if(done||!(p in hold)||now-since<hold[p])return true;
   done=true;
   if(p==='open')c.go('/admin');
   if(p==='fist')lockAdmin();
   if(p==='cross')el('.cmdHand > button')?.click();
   if(p==='frame')document.body.classList.toggle('handFocus');
   if(p==='yes')effect('handParty');
   if(p==='no'||p==='clap'){el('.cmdCard header button')?.click();document.querySelectorAll('.handArmed').forEach(n=>n.classList.remove('handArmed'))}
   return true;
  },
  end(){light(null);document.body.classList.remove('handFocus');const box=el('.adminContent');if(box)box.style.zoom=''},
 };
}
