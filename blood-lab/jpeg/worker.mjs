import {inspectJPEG,makeBloodJPEG,bloodDecode,diff,median,MAX_BYTES} from './core.mjs';
import {initJPEGMagick,magickDecode} from './magick.mjs';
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
self.onmessage=async({data:{file}})=>{
 try{
  if(file&&file.size>MAX_BYTES)throw Error('JPEG-тест: до 8 МиБ.');
  status('Читаем JPEG…');
  const bytes=new Uint8Array(file?await file.arrayBuffer():await (async()=>{const r=await fetch('./sample.jpg?v=0173');if(!r.ok)throw Error('Не удалось открыть тестовый JPEG.');return r.arrayBuffer()})());
  const info=inspectJPEG(bytes);
  status('Загружаем Blood JPEG…');
  let t=performance.now();
  const response=await fetch('./jpeg.wasm?v=0173');if(!response.ok)throw Error('Не удалось открыть Blood WASM.');
  let e=await makeBloodJPEG(await response.arrayBuffer());const bloodInit=performance.now()-t;
  status('Blood: декодирование и выдача RGBA…');
  const b=timings();let pixels;
  for(let i=0;i<4;i++){const r=bloodDecode(e,bytes,info);if(i){b.decode.push(r.decodeMs);b.copy.push(r.copyMs);}pixels=r.pixels;}
  const bloodTotal=median(b.decode.map((v,i)=>v+b.copy[i]));
  e=null;
  status('Загружаем текущий кодек ImageMagick…');
  t=performance.now();await initJPEGMagick();const magickInit=performance.now()-t;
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
 }catch(err){self.postMessage({error:err?.message||String(err)});}
};
