// Run a bounded native PDF candidate independently of the established PDF.js
// route. A slow or unsupported candidate never delays a completed reference
// by more than 100 ms; the native worker is always terminable.
import {verifyPDFTextPages} from './blood-lab/pdftext/core.mjs?v=0223';
const MiB=1048576;
export function startPDFTextPilot(file,run,signal){
 if(file.size<16384||file.size>4*MiB)return {choose:async pages=>({pages,native:false}),stop(){}};
 const controller=new AbortController();let stopped=false;
 const stop=()=>{if(stopped)return;stopped=true;controller.abort();signal?.removeEventListener('abort',stop)};
 signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const candidate=(async()=>{if(stopped)return null;const input=await file.arrayBuffer();if(stopped)return null;return await run(input,controller.signal)})().catch(()=>null);
 return {async choose(reference){
  let timer;try{
   const pages=await Promise.race([candidate,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),100)})]);
   if(!pages||stopped)return {pages:reference,native:false};
   return {pages:verifyPDFTextPages(pages,reference),native:true};
  }catch{return {pages:reference,native:false}}
  finally{clearTimeout(timer);stop()}
 },stop};
}
