// Ref callback: drag an element by its main button, keep it on screen and remember where it was left.
const make=(key:string)=>(node:HTMLElement|null)=>{
 if(!node)return;
 let x=0,y=0,from:{px:number;py:number;x:number;y:number}|null=null,moved=false;
 try{[x,y]=JSON.parse(localStorage.getItem(key)||'[0,0]')}catch{/* start in the default place */}
 const place=()=>{node.style.translate=`${x}px ${y}px`;const r=node.getBoundingClientRect();x+=Math.max(0,4-r.left)-Math.max(0,r.right-innerWidth+4);y+=Math.max(0,4-r.top)-Math.max(0,r.bottom-innerHeight+4);node.style.translate=`${x}px ${y}px`};
 const down=(e:PointerEvent)=>{moved=false;const grip=(e.target as Element).closest('[data-grip]');if(grip)from={px:e.clientX,py:e.clientY,x,y}};
 const move=(e:PointerEvent)=>{if(!from)return;const dx=e.clientX-from.px,dy=e.clientY-from.py;if(!moved&&Math.hypot(dx,dy)<8)return;moved=true;x=from.x+dx;y=from.y+dy;place()};
 const up=()=>{if(from&&moved)try{localStorage.setItem(key,JSON.stringify([x,y]))}catch{/* not remembered */}from=null};
 const click=(e:MouseEvent)=>{if(moved&&e.isTrusted){e.stopPropagation();e.preventDefault()}moved=false};
 node.addEventListener('pointerdown',down);node.addEventListener('click',click,true);
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);window.addEventListener('resize',place);
 place();
 return()=>{node.removeEventListener('pointerdown',down);node.removeEventListener('click',click,true);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);window.removeEventListener('resize',place)};
};
export const dragHand=make('yn-pos-hand'),dragLock=make('yn-pos-lock');
