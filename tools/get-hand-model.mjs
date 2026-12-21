// Puts MediaPipe's runtime and hand model in public/ so the site serves them itself.
import{cp,mkdir,stat,writeFile}from'node:fs/promises';
const out='public/mediapipe',model=out+'/hand_landmarker.task';
await mkdir(out,{recursive:true});
await cp('node_modules/@mediapipe/tasks-vision/wasm',out+'/wasm',{recursive:true});
try{await stat(model)}catch{
 try{const r=await fetch('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task');if(!r.ok)throw new Error('HTTP '+r.status);await writeFile(model,Buffer.from(await r.arrayBuffer()));console.log('Hand model downloaded.')}
 catch(e){console.warn('WARNING: hand model not downloaded, so hand control will not start.',e.message)}
}
