import {mergePDF} from './merge-core.mjs?v=0225';
import {limits} from './formats.js';
self.onmessage=async({data:{files,policy:requested}})=>{
 try{
  // Worker determines policy locally; main-thread mobile classification may only tighten it.
  const policy=limits();if(requested?.mobile){policy.mobile=true;policy.maxPixels=Math.min(policy.maxPixels,16000000);policy.budget=Math.min(policy.budget,160*1024**2)}
  let codec=null;
  const convertImage=async(bytes,type,remaining)=>{
   if(!codec){const [m,w]=await Promise.all([import('./magick-core.js?v=013'),import('./wasm-loader.js')]);await m.initMagick(await w.loadWasm(),policy);codec=m}
   return codec.convertMagick(bytes,type,'PDF',{quality:1,losslessPDF:true,remaining},policy);
  };
  const nativeCodec=async()=> (await import('./blood-lab/pdfmerge/core.mjs?v=0225')).loadBloodPDFMerge();
  const result=await mergePDF(files,{policy,convertImage,nativeCodec,onProgress:p=>self.postMessage({progress:p})});
  self.postMessage(result,[result.bytes.buffer]);
 }catch(e){self.postMessage({error:e.message||'Ошибка объединения'})}
}
