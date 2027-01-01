import {inspectJPEG,makeBloodJPEG,bloodDecode,diff,median,MAX_BYTES} from './core.mjs';
import {initJPEGMagick,magickDecode} from './magick.mjs';
import {validateBatch,runBatch} from './batch.mjs?v=0175';
import {benchmarkPNG} from './png-benchmark.mjs?v=0176';
const status=text=>self.postMessage({status:text});
const timings=()=>({decode:[],copy:[]});
async function nativeDecode(bytes,{width,height}){
 const t=performance.now();
 const img=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),{colorSpaceConversion:'none',imageOrientation:'none',premultiplyAlpha:'none'});
 try{
  if(img.width!==width||img.height!==height)throw Error('Браузер изменил ориентацию.');
  const canvas=new OffscreenCanvas(width,height),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0);
  return {pixels:ctx.getImageData(0,0,width,height).data,ms:performance.now()-t};
 }finally{img.close();}
}
let bloodExports=null,magickReady=false,busy=false;
async function read(file){
 if(file&&file.size>MAX_BYTES)throw Error('JPEG-тест: до 8 МиБ.');
 return new Uint8Array(file?await file.arrayBuffer():await (async()=>{const r=await fetch('./sample.jpg?v=0173');if(!r.ok)throw Error('Не удалось открыть тестовый JPEG.');return r.arrayBuffer()})());
}
async function initBlood(){
 if(bloodExports)return {exports:bloodExports,ms:0,reused:true};
 status('Загружаем Blood JPEG…');
 const t=performance.now(),response=await fetch('./jpeg.wasm?v=0173');
 if(!response.ok)throw Error('Не удалось открыть Blood WASM.');
 bloodExports=await makeBloodJPEG(await response.arrayBuffer());
 return {exports:bloodExports,ms:performance.now()-t,reused:false};
}
async function initMagick(){
 if(magickReady)return {ms:0,reused:true};
 status('Загружаем текущий кодек ImageMagick…');
 const t=performance.now();await initJPEGMagick();magickReady=true;
 return {ms:performance.now()-t,reused:false};
}
self.onmessage=async({data:{files=[],repeat=false,png=false}})=>{
 if(busy)return;busy=true;
 try{
  const sources=validateBatch(files,repeat);
  if(png){
   if(sources.length!==1)throw Error('Для теста PNG выберите один JPEG.');
   status('Читаем JPEG…');
   const bytes=await read(sources[0]);inspectJPEG(bytes);
   const bi=await initBlood(),mi=await initMagick();
   const r=benchmarkPNG(bi.exports,bytes,status);
   self.postMessage({png:{...r,bloodInit:bi.ms,magickInit:mi.ms}},[r.bloodBytes.buffer,r.magickBytes.buffer]);return;
  }
  if(sources.length>1){
   const result=await runBatch(sources,{read,initBlood,initMagick,decodeMagick:magickDecode,status});
   self.postMessage({batch:result});return;
  }
  status('Читаем JPEG…');
  const bytes=await read(sources[0]),info=inspectJPEG(bytes);
  const bi=await initBlood(),e=bi.exports,bloodInit=bi.ms;
  let t;
  status('Blood: декодирование и выдача RGBA…');
  const b=timings();let pixels;
  for(let i=0;i<4;i++){const r=bloodDecode(e,bytes,info);if(i){b.decode.push(r.decodeMs);b.copy.push(r.copyMs);}pixels=r.pixels;}
  const bloodTotal=median(b.decode.map((v,i)=>v+b.copy[i]));
  const mi=await initMagick(),magickInit=mi.ms;
  const m=[];let comparison;
  for(let i=0;i<4;i++){
   status('ImageMagick: прогон '+(i+1)+' из 4…');
   t=performance.now();const r=magickDecode(bytes,info);const ms=performance.now()-t;
   if(i)m.push(ms);if(i===3)comparison=diff(pixels,r);
  }
  let browser=null,browserDiff=null,browserReason=null;
  if(info.tagged)browserReason='Пропущен: JPEG содержит APP1/APP2/APP14; возможны ICC/EXIF и различия в цвете/ориентации.';
  else if(typeof createImageBitmap!=='function'||typeof OffscreenCanvas!=='function')browserReason='Нет API createImageBitmap/OffscreenCanvas.';
  else{
   try{status('Встроенный декодер браузера…');const ts=[];
    for(let i=0;i<4;i++){const r=await nativeDecode(bytes,info);if(i)ts.push(r.ms);if(i===3)browserDiff=diff(pixels,r.pixels);}
    browser=median(ts);
   }catch(err){browserReason=err.message;}
  }
  self.postMessage({result:{...info,size:bytes.length,blood:median(b.decode),copy:median(b.copy),bloodTotal,bloodInit,magick:median(m),magickInit,comparison,browser,browserDiff,browserReason}});
 }catch(err){self.postMessage({error:err?.message||String(err)});}finally{busy=false;}
};
