// A separate disposable worker: on an unsupported JPEG, trap, timeout, or
// codec loading failure, release it and continue with the normal converter.
// No source buffer is transferred/detached; the File is still available.
export function canTryBlood(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='JPEG'&&target==='PNG'&&file.size>0&&file.size<=8*1048576&&!options.resize&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=4000000;
}
export async function tryBloodFile(file,type,target,options,policy,signal,progress=()=>{},workerFactory=()=>new Worker(new URL('./blood-jpeg-worker.mjs?v=0177',import.meta.url),{type:'module'}),timeout=15000){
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
  try{w.postMessage({file,options,policy})}catch{finish(null)}
 });
}
