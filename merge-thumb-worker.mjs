// A small, disposable preview only. Never supplies input to the PDF writer.
import {detectBytes,imageInfo,planSize,limits,MiB} from './formats.js';
const mime={JPEG:'image/jpeg',PNG:'image/png',BMP:'image/bmp',AVIF:'image/avif',HEIC:'image/heic',TIFF:'image/tiff'};
const SIDE=128,MAX_THUMB=1024**2;
let codec=null;
self.onmessage=async({data:{file,policy:requested}})=>{
 try{
  const policy=limits();if(requested?.mobile){policy.mobile=true;policy.maxPixels=Math.min(policy.maxPixels,16000000);policy.budget=Math.min(policy.budget,160*MiB)}
  if(file.size<=0||file.size>30*MiB)throw Error('Размер файла');
  const bytes=new Uint8Array(await file.arrayBuffer());const type=detectBytes(bytes,'');if(!mime[type])throw Error('Не фотография');
  const info=imageInfo(bytes,type);planSize(info,{resize:SIDE},policy);
  if(type==='TIFF'&&info.pages!==1)throw Error('Многостраничный TIFF');
  // Native decoding first; a local WASM fallback covers iPhone HEIC and TIFF.
  if(typeof createImageBitmap==='function'&&typeof OffscreenCanvas==='function'){
   let bitmap;
   try{
    bitmap=await createImageBitmap(new Blob([bytes],{type:mime[type]}));
    const scale=Math.min(1,SIDE/Math.max(bitmap.width,bitmap.height));
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await canvas.convertToBlob({type:'image/png'});if(blob.size>MAX_THUMB)throw Error('Миниатюра слишком большая');
    self.postMessage({blob});return;
   }catch{}finally{bitmap?.close()}
  }
  if(!codec){const [m,w]=await Promise.all([import('./magick-core.js?v=013'),import('./wasm-loader.js')]);await m.initMagick(await w.loadWasm(),policy);codec=m}
  const result=codec.convertMagick(bytes,type,'PNG',{resize:SIDE,quality:.8,remaining:MAX_THUMB},policy);
  self.postMessage({blob:new Blob([result.bytes],{type:'image/png'})});
 }catch{self.postMessage({error:true})}
};
