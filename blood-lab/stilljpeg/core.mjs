// Direct Blood single-frame GIF / VP8L / VP8 -> JPEG; no intermediate PNG.
// Preserve compatible ICC bytes; no physical density is invented.
import {checkStillInput,gifIndices} from '../still/core.mjs?v=0186';
import {checkVP8} from '../vp8png/core.mjs?v=0191';
import {addJPEGMetadata} from '../pngjpeg/core.mjs?v=0184';
import {scoreJPEG} from '../rasterjpeg/core.mjs?v=0190';
import {jpegMetadata} from '../jpeg/png-convert.mjs';
import {bloodDecode,inspectJPEG} from '../jpeg/core.mjs';
import {MAX_RESULTS} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const refuse=s=>{throw Error('Blood GIF/WebP → JPEG: '+s)};
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
export const STILLJPEG_HASH='8bc86a59ca827d7846f20fd85aae2d282b3c540c9e22e9a37cf8cb89d0f2f59e';
export async function makeBloodStillJPEG(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==STILLJPEG_HASH)refuse('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)refuse('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleStillJPEG(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['GIF','WebP'].includes(type)&&target==='JPEG'&&file.size>0&&file.size<=8*MiB&&!options.resize&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkStillJPEG(bytes,type,policy,options={}){
 let m,kind;
 if(type==='GIF'){m=checkStillInput(bytes,type,policy,options);kind=1}
 else if(type==='WebP'){
  try{m=checkStillInput(bytes,type,policy,options);kind=2}
  catch{m=checkVP8(bytes,policy,options);kind=3}
 }else refuse('формат');
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(32*m.width*m.height+bytes.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)refuse('лимит памяти');
 return {...m,kind,outputDpi:null};
}
export function verifyStillRGBA(m,rgba){
 const w=m.width,h=m.height;
 if(rgba.length!==4*w*h)refuse('размер декодированного растра');
 if(m.type==='GIF'){
  const indices=gifIndices(m),order=[];
  if(m.interlace){for(const [start,step] of [[0,8],[4,8],[2,4],[1,2]])for(let y=start;y<h;y+=step)order.push(y)}
  else for(let y=0;y<h;y++)order.push(y);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const index=indices[y*w+x],a=(order[y]*w+x)*4,c=index*3;
   if(c+2>=m.palette.length||rgba[a]!==m.palette[c]||rgba[a+1]!==m.palette[c+1]||rgba[a+2]!==m.palette[c+2]||rgba[a+3]!==(m.transparent===index?0:255))refuse('GIF: изменён цвет или альфа');
  }
 }else if(m.ch===3){for(let i=3;i<rgba.length;i+=4)if(rgba[i]!==255)refuse('неожиданная прозрачность WebP')}
}
export function nativeStillJPEG(e,input,m){
 const n=m.width*m.height*4,cap=Math.min(32*MiB,6*m.width*m.height+65536);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let d=0,q=0;
 try{
  d=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!q||Math.max(p+input.length,d+n,q+cap)>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.still_to_jpeg(p,input.length,m.width,m.height,m.kind,d,n,q,cap);if(len<=0||len>cap)refuse('кодирование '+len);
  return {bytes:addJPEGMetadata(new Uint8Array(e.memory.buffer,q,len),m),rgba:new Uint8Array(e.memory.buffer,d,n).slice()};
 }finally{if(q)e.blood_free(q,cap);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export async function pilotStillJPEG(input,type,policy,options={},init,report=()=>{}){
 const m=checkStillJPEG(input,type,policy,options);report('Blood: '+type+' → JPEG (4:4:4)');
 const e=await init('stilljpeg'),r=nativeStillJPEG(e,input,m),j=jpegMetadata(r.bytes);
 if(r.bytes.length>MAX_RESULTS||r.bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS)||r.bytes.length>8*MiB)refuse('лимит результата');
 if(j.width!==m.width||j.height!==m.height||j.orientation!==1||!same(m.icc,j.icc)||j.dpi)refuse('метаданные результата не совпали');
 verifyStillRGBA(m,r.rgba);
 const score=scoreJPEG(r.rgba,bloodDecode(e,r.bytes,inspectJPEG(r.bytes)).pixels);
 if(score.psnr<30||score.max>120)refuse('проверка качества');
 return {bytes:r.bytes,mime:'image/jpeg',width:m.width,height:m.height,metadata:{sourceDpi:null,outputDpi:null,iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-still-jpeg',quality:90,note:'Blood: '+type+' → JPEG (4:4:4) без промежуточного PNG. JPEG использует сжатие с потерями. Проверены размер, ICC и качество.'+(m.ch===4?' Прозрачность сведена на белый фон.':'')}};
}
