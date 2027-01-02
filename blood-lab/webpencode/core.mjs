// Lossless WebP is the existing 100% setting, not a replacement for lossy
// quality 75/90. Preserve all decoded samples including hidden RGB under alpha.
import {checkPNG8Input} from '../png8/core.mjs?v=0185';
import {verifyRasterRGBA} from '../rasterjpeg/core.mjs?v=0190';
import {checkTIFF8Input} from '../tiff8/core.mjs?v=0195';
import {checkPilotJPEG} from '../../blood-jpeg-pilot.mjs';
import {checkStillInput,checkWebP} from '../still/core.mjs?v=0186';
import {verifyStillRGBA} from '../stilljpeg/core.mjs?v=0192';
import {verifyICC} from '../tiff16/core.mjs?v=0194';
import {decodeRows} from '../../png-depth.mjs';
import {orientXY} from '../jpeg/png-convert.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const maxBytes=type=>['BMP','TIFF'].includes(type)?24*MiB:8*MiB;
const refuse=s=>{throw Error('Blood WebP lossless: '+s)};
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
export const WEBPENCODE_HASH='36d4486cccb2ae620be327b52210f8727de84bdba198b7c9786c91e38d8f6b3d';
export async function makeBloodWebPEncode(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==WEBPENCODE_HASH)refuse('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)refuse('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleWebPEncode(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['PNG','JPEG','GIF','BMP','TIFF'].includes(type)&&target==='WebP'&&Number(options.quality)===1&&file.size>0&&file.size<=maxBytes(type)&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkWebPEncode(input,type,policy,options={}){
 if(input.length>maxBytes(type)||Number(options.quality)!==1||options.resize||options.pdfIcc||options.dpiOverride)refuse('режим или размер файла');
 let m;
 if(type==='PNG'){
  const p=checkTIFF8Input(input,policy,options);
  if(p.dpi||p.p.list.some(x=>x.type==='eXIf'))refuse('WebP не сохраняет DPI или неподтверждённую ориентацию');
  m={...p,width:p.p.width,height:p.p.height,kind:1,orientation:1,type};
 }else if(type==='JPEG'){
  const j=checkPilotJPEG(input);if(j.dpi)refuse('WebP не сохраняет физический DPI');
  if(j.icc&&j.components===1)refuse('неподходящий серый ICC');verifyICC(j.icc);
  m={width:j.width,height:j.height,icc:j.icc,dpi:null,kind:2,orientation:j.orientation,ch:3,type};
 }else if(type==='GIF')m={...checkStillInput(input,type,policy,options),kind:3,orientation:1};
 else if(type==='BMP'||type==='TIFF'){
  const r=checkPNG8Input(input,type,policy,options);
  if(r.dpi)refuse('WebP не сохраняет физический DPI');
  m={...r,kind:type==='BMP'?4:5,orientation:1};
 }else refuse('формат');
 planSize({width:m.width,height:m.height},{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(m.width*m.height>MAX||36*m.width*m.height+input.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)refuse('лимит памяти');
 return {...m,ow:m.orientation>=5?m.height:m.width,oh:m.orientation>=5?m.width:m.height};
}
export function attachWebPICC(raw,m){
 const meta=checkWebP(raw);if(meta.icc||meta.width!==m.ow||meta.height!==m.oh)refuse('неожиданный контейнер');
 if(!m.icc)return raw.slice();
 // The pinned encoder emits simple RIFF/VP8L. Insert standard VP8X + ICCP
 // without touching the compressed VP8L payload.
 if(String.fromCharCode(...raw.subarray(12,16))!=='VP8L')refuse('неожиданный тип WebP');
 const n=m.icc.length,pad=n&1,out=new Uint8Array(raw.length+18+8+n+pad),d=new DataView(out.buffer);
 out.set(raw.subarray(0,12));d.setUint32(4,out.length-8,true);
 out.set([86,80,56,88],12);d.setUint32(16,10,true);out[20]=32|(meta.ch===4?16:0);
 const u24=(p,v)=>{out[p]=v&255;out[p+1]=(v>>>8)&255;out[p+2]=(v>>>16)&255};
 u24(24,m.ow-1);u24(27,m.oh-1);
 out.set([73,67,67,80],30);d.setUint32(34,n,true);out.set(m.icc,38);out.set(raw.subarray(12),38+n+pad);
 return out;
}
export function verifySourceRGBA(m,rgba){
 if(rgba.length!==4*m.width*m.height)refuse('размер декодированного растра');
 if(m.type==='BMP'||m.type==='TIFF'){verifyRasterRGBA(m,rgba);return}
 if(m.type==='GIF'){verifyStillRGBA(m,rgba);return}
 if(m.type==='JPEG'){for(let i=3;i<rgba.length;i+=4)if(rgba[i]!==255)refuse('неожиданная альфа JPEG');return}
 const rows=decodeRows(m.p),ch=m.ch,gray=ch<=2,alpha=ch===2||ch===4;
 for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
  const i=y*rows.stride+1+x*ch,j=(y*m.width+x)*4;
  if(rgba[j]!==rows.raw[i]||rgba[j+1]!==rows.raw[i+(gray?0:1)]||rgba[j+2]!==rows.raw[i+(gray?0:2)]||rgba[j+3]!== (alpha?rows.raw[i+ch-1]:255))refuse('изменён исходный PNG-сэмпл');
 }
}
export function nativeWebPEncode(e,input,m){
 const n=m.width*m.height*4,cap=Math.min(24*MiB,6*m.width*m.height+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let d=0,q=0;
 try{
  d=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!q||Math.max(p+input.length,d+n,q+cap)>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.raster_to_webp(p,input.length,m.width,m.height,m.kind,m.orientation,d,n,q,cap);if(len<=0||len>cap)refuse('кодирование '+len);
  const rgba=new Uint8Array(e.memory.buffer,d,n).slice();verifySourceRGBA(m,rgba);
  return {bytes:attachWebPICC(new Uint8Array(e.memory.buffer,q,len),m),rgba};
 }finally{if(q)e.blood_free(q,cap);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export function verifyWebP(e,bytes,m,source){
 const v=checkWebP(bytes);
 if(v.width!==m.ow||v.height!==m.oh||!same(v.icc,m.icc)||v.dpi)refuse('метаданные результата не совпали');
 const n=m.ow*m.oh*4,p=e.blood_alloc(bytes.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let q=0;
 try{
  q=e.blood_alloc(n,16)>>>0;if(!q||Math.max(q+n,p+bytes.length)>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,bytes.length).set(bytes);
  if(e.decode_webp(p,bytes.length,m.ow,m.oh,q,n)!==0)refuse('проверочное декодирование не удалось');
  const actual=new Uint8Array(e.memory.buffer,q,n);
  if(m.orientation===1){if(!same(actual,source))refuse('изменён пиксель WebP')}
  else {
   const step=4*([2,3].includes(m.orientation)?-1:[5,8].includes(m.orientation)?m.width:[6,7].includes(m.orientation)?-m.width:1);
   for(let y=0;y<m.oh;y++){const [sx,sy]=orientXY(0,y,m.width,m.height,m.orientation);let i=(sy*m.width+sx)*4,j=y*m.ow*4;
    for(let x=0;x<m.ow;x++,i+=step,j+=4)for(let k=0;k<4;k++)if(actual[j+k]!==source[i+k])refuse('изменён пиксель WebP');
   }
  }
  return n;
 }finally{if(q)e.blood_free(q,n);e.blood_free(p,bytes.length)}
}
export async function pilotWebPEncode(input,type,policy,options={},init,report=()=>{}){
 const m=checkWebPEncode(input,type,policy,options);report('Blood: '+type+' → WebP без потерь (100%)');
 const e=await init('webpencode'),r=nativeWebPEncode(e,input,m);
 if(r.bytes.length>MAX_RESULTS||r.bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS)||r.bytes.length>8*MiB)refuse('лимит результата');
 const count=verifyWebP(e,r.bytes,m,r.rgba);
 return {bytes:r.bytes,mime:'image/webp',width:m.ow,height:m.oh,metadata:{sourceDpi:null,outputDpi:null,iccPresent:!!m.icc,iccPreserved:m.icc&&!m.assigned?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-webp-lossless',quality:100,iccAssigned:!!m.assigned,note:'Blood: '+type+' → WebP без потерь (100%). Повторно декодированы и проверены '+count.toLocaleString('ru-RU')+' RGBA-значений, ICC и размеры.'+(m.assigned?' Встроен стандартный sRGB согласно исходной декларации.':'')+' Исходный файл не изменён.'}};
}
