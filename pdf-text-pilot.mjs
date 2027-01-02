// Run a bounded native PDF candidate independently of the established PDF.js
// route. A slow or unsupported candidate never delays a completed reference
// by more than 100 ms; the native worker is always terminable.
import {verifyPDFTextPages} from './blood-lab/pdftext/core.mjs?v=0224';
const MiB=1048576;
export function startPDFTextPilot(file,run,signal){
 if(file.size<16384||file.size>4*MiB)return {fast:async()=>null,choose:async pages=>({pages,native:false}),stop(){}};
 const controller=new AbortController();let stopped=false;
 const stop=()=>{if(stopped)return;stopped=true;controller.abort();signal?.removeEventListener('abort',stop)};
 signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const candidate=(async()=>{if(stopped)return null;const input=await file.arrayBuffer();if(stopped)return null;return await run(input,controller.signal)})().catch(()=>null);
 const wait=async ms=>{let timer;try{return await Promise.race([candidate,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})])}finally{clearTimeout(timer)}};
 return {async fast(){
  // Only an exact ReportLab-style file header makes the strict verifier
  // likely to succeed. Otherwise start PDF.js immediately.
  if(stopped)return null;
  try{
   const h=new TextDecoder('latin1').decode(await file.slice(0,128).arrayBuffer());
   if(!/^%PDF-1\.[3-7]\n%[^\x00-\x7f]{4} ReportLab Generated PDF document \(opensource\)\n/.test(h))return null;
   const result=await wait(250);
   if(stopped||!result?.strict||!Array.isArray(result.pages))return null;
   if(!result.pages.length||result.pages.length>30||result.pages.some(v=>typeof v!=='string')||result.pages.reduce((n,v)=>n+v.length,0)>8*MiB)return null;
   stop();return result.pages;
  }catch{return null}
 },async choose(reference){
  try{
   const result=await wait(100),pages=Array.isArray(result)?result:result?.pages;
   if(!pages||stopped)return {pages:reference,native:false};
   return {pages:verifyPDFTextPages(pages,reference),native:true};
  }catch{return {pages:reference,native:false}}
  finally{stop()}
 },stop};
}
