// A separate disposable worker: on an unsupported JPEG, trap, timeout, or
// codec loading failure, release it and continue with the normal converter.
// No source buffer is transferred/detached; the File is still available.
export function canTryBlood(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&((['JPEG','PNG','BMP','TIFF','GIF','WebP','ICO'].includes(type)&&target==='PDF'&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8||Number(options.quality)===1))||(type==='ICO'&&(target==='PNG'||target==='TIFF'||target==='JPEG'||target==='WebP'&&Number(options.quality)===1))||(['PNG','JPEG','GIF','BMP','TIFF','WebP'].includes(type)&&target==='ICO'&&[32,64,128,256].includes(Number(options.icon)||256))||(type==='JPEG'&&(target==='PNG'||target==='TIFF'))||(type==='PNG'&&(target==='JPEG'||target==='TIFF'))||(['TIFF','BMP','GIF','WebP'].includes(type)&&target==='PNG')||(['TIFF','BMP','GIF','WebP'].includes(type)&&target==='JPEG')||(['BMP','GIF','WebP'].includes(type)&&target==='TIFF')||(['PNG','JPEG','GIF','BMP','TIFF'].includes(type)&&target==='WebP'&&Number(options.quality)===1))&&file.size>0&&file.size<=(['TIFF','BMP'].includes(type)?24:8)*1048576&&!options.resize&&(target==='PDF'||target==='ICO'||target==='WebP'&&Number(options.quality)===1||target==='TIFF'||target==='PNG'&&['TIFF','BMP','GIF','WebP','ICO'].includes(type)||!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=4000000;
}
export async function tryBloodFile(file,type,target,options,policy,signal,progress=()=>{},workerFactory=()=>new Worker(new URL('./blood-jpeg-worker.mjs?v=0208',import.meta.url),{type:'module'}),timeout=15000){
 if(signal?.aborted)throw new DOMException('Отменено','AbortError');
 if(!canTryBlood(file,type,target,options,policy))return null;
 return new Promise((ok,fail)=>{
  let w;try{w=workerFactory()}catch{return ok(null)}
  let done=false,timer;
  const finish=(r,error)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);w.terminate();error?fail(error):ok(r)};
  const cancel=()=>finish(null,new DOMException('Отменено','AbortError'));
  timer=setTimeout(()=>finish(null),timeout);
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted){cancel();return}
  w.onmessage=e=>{if(e.data?.progress){progress(e.data.progress);return}finish(e.data?.result||null)};
  w.onerror=()=>finish(null);
  try{w.postMessage({file,type,target,options,policy})}catch{finish(null)}
 });
}


// Reuse one verified WASM instance over a sequential batch. Never reuse
// a worker after timeout, a codec failure, or cancellation; the input File
// belongs to the caller. No parallel work is sent to the same worker.
export function createBloodBatch(workerFactory=()=>new Worker(new URL('./blood-jpeg-worker.mjs?v=0208',import.meta.url),{type:'module'}),timeout=15000){
 let worker=null,active=null,closed=false,route=null;
 const drop=()=>{try{worker?.terminate()}catch{}worker=null;route=null;};
 const close=()=>{closed=true;if(active)active();else drop();};
 async function convert(file,type,target,options,policy,signal,progress=()=>{}){
  if(signal?.aborted)throw new DOMException('Отменено','AbortError');
  if(closed||!canTryBlood(file,type,target,options,policy)||active)return null;
  const key=type+'→'+target;if(worker&&route!==key)drop();
  try{worker??=workerFactory();route=key}catch{return null}
  return new Promise((ok,fail)=>{
   const w=worker;let done=false,timer;
   const finish=(r,error)=>{
    if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
    w.onmessage=null;w.onerror=null;active=null;
    if(!r||error||closed)drop();
    error?fail(error):ok(r);
   };
   const cancel=()=>finish(null,new DOMException('Отменено','AbortError'));
   active=cancel;timer=setTimeout(()=>finish(null),timeout);
   signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted){cancel();return}
   w.onmessage=e=>{if(e.data?.progress){progress(e.data.progress);return}finish(e.data?.result||null)};
   w.onerror=()=>finish(null);
   try{w.postMessage({file,type,target,options,policy})}catch{finish(null)}
  });
 }
 return {convert,close};
}
