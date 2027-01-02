// Direct Blood BMP / still GIF / VP8L / VP8 -> TIFF. Independently validate
// BMP and GIF raster; TIFF strips compare against all native decoded samples.
import {checkPNG8Input} from '../png8/core.mjs?v=0185';
import {checkStillJPEG,verifyStillRGBA} from '../stilljpeg/core.mjs?v=0192';
import {verifyRasterRGBA} from '../rasterjpeg/core.mjs?v=0190';
import {attachTIFFMetadata,verifyTIFFSamples} from '../tiff16/core.mjs?v=0194';
import {MAX_RESULTS} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const refuse=s=>{throw Error('Blood BMP/GIF/WebP → TIFF: '+s)};
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export const RASTERTIFF_HASH='42d21ba0422c7345c162c2777ebbe9fb08aa6c2e616b5d81694e6c2d1959175e';
export async function makeBloodRasterTIFF(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==RASTERTIFF_HASH)refuse('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)refuse('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleRasterTIFF(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['BMP','GIF','WebP'].includes(type)&&target==='TIFF'&&file.size>0&&file.size<=(type==='BMP'?24:8)*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkRasterTIFF(bytes,type,policy,options={}){
 const m=type==='BMP'?{...checkPNG8Input(bytes,type,policy,options),kind:4}:checkStillJPEG(bytes,type,policy,options);
 const p={width:m.width,height:m.height,depth:8,color:m.ch===4?6:2};
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(34*p.width*p.height+bytes.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)refuse('лимит памяти');
 return {...m,p,assigned:false};
}
export function nativeRasterTIFF(e,input,m){
 const {width:w,height:h}=m.p,n=w*h*4,cap=Math.min(24*MiB,Math.ceil(w*h*m.ch*1.04)+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let d=0,q=0;
 try{
  d=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!q||Math.max(p+input.length,d+n,q+cap)>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.raster_to_tiff(p,input.length,w,h,m.kind,m.ch,d,n,q,cap);if(len<=0||len>cap)refuse('кодирование '+len);
  const rgba=new Uint8Array(e.memory.buffer,d,n);
  if(m.type==='BMP')verifyRasterRGBA(m,rgba);else verifyStillRGBA(m,rgba);
  const stride=w*m.ch+1,rows=new Uint8Array(stride*h);
  for(let y=0;y<h;y++){
   let i=y*w*4,j=y*stride+1;
   if(m.ch===4)rows.set(rgba.subarray(i,i+w*4),j);
   else for(let x=0;x<w;x++,i+=4,j+=3){rows[j]=rgba[i];rows[j+1]=rgba[i+1];rows[j+2]=rgba[i+2];}
  }
  return {bytes:attachTIFFMetadata(new Uint8Array(e.memory.buffer,q,len),m),source:{raw:rows,stride}};
 }finally{if(q)e.blood_free(q,cap);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export async function pilotRasterTIFF(input,type,policy,options={},init,report=()=>{}){
 const m=checkRasterTIFF(input,type,policy,options);report('Blood: '+type+' → TIFF 8 бит');
 const {bytes,source}=nativeRasterTIFF(await init('rastertiff'),input,m);
 if(bytes.length>MAX_RESULTS||bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))refuse('лимит результата');
 const v=verifyTIFFSamples(bytes,m,8,source);
 return {bytes,mime:'image/tiff',width:m.p.width,height:m.p.height,metadata:{sourceDpi:round(m.dpi),outputDpi:round(v.dpi),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-raster-tiff',note:'Blood: '+type+' → TIFF '+(v.compression===8?(v.predictor===2?'Deflate + Predictor':'Deflate'):'без сжатия')+', без промежуточного PNG. Проверены '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, DPI и ICC.'+(m.ch===4?' Прозрачность сохранена.':'')+' Исходный файл не изменён.'}};
}
