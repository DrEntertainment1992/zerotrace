// Direct JPEG decode + TIFF Deflate, no intermediate PNG or re-encoding JPEG.
import {checkPilotJPEG} from '../../blood-jpeg-pilot.mjs';
import {orientXY} from '../jpeg/png-convert.mjs';
import {attachTIFFMetadata,verifyICC,verifyTIFFSamples} from '../tiff16/core.mjs?v=0189';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const refuse=s=>{throw Error('Blood JPEG TIFF: '+s)};
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export const JPEGTIFF_HASH='c5fd491570d01d3062b8440ec45fb10db6dd8fca647b3e782b6c47893b7f2213';
export async function makeBloodJPEGTIFF(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==JPEGTIFF_HASH)refuse('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)refuse('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleJPEGTIFF(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='JPEG'&&target==='TIFF'&&file.size>0&&file.size<=8*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkJPEGTIFF(bytes,policy,options={}){
 const jpeg=checkPilotJPEG(bytes),ch=jpeg.components===1?1:3;
 // Gray with tagged profile remains on the existing path; do not relabel.
 if(ch===1&&jpeg.icc)refuse('серый ICC не проверен для TIFF');
 verifyICC(jpeg.icc);
 const p={width:jpeg.w,height:jpeg.h,depth:8,color:ch===1?0:2};
 planSize(p,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(34*p.width*p.height+bytes.length+3*(jpeg.icc?.length||0)+32*MiB+retained>policy.budget)refuse('лимит памяти');
 return {p,ch,dpi:jpeg.dpi,icc:jpeg.icc,assigned:false,jpeg};
}
export function nativeJPEGTIFF(e,input,m){
 const {width:w,height:h,orientation}=m.jpeg,n=w*h*4,cap=Math.min(24*MiB,Math.ceil(w*h*m.ch*1.04)+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let d=0,q=0;
 try{
  d=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!q||p+input.length>e.memory.buffer.byteLength||d+n>e.memory.buffer.byteLength||q+cap>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.jpeg_to_tiff(p,input.length,w,h,orientation,m.ch,d,n,q,cap);if(len<=0||len>cap)refuse('кодирование '+len);
  const rgba=new Uint8Array(e.memory.buffer,d,n),stride=m.p.width*m.ch+1,rows=new Uint8Array(stride*m.p.height);
  // Independently orient the decoder's original RGBA samples in JS for the
  // shared TIFF strip verifier. No resampling or approximated pixel comparison.
  const step=4*([2,3].includes(orientation)?-1:[5,8].includes(orientation)?w:[6,7].includes(orientation)?-w:1);
  for(let y=0;y<m.p.height;y++){
   const [sx,sy]=orientXY(0,y,w,h,orientation);
   let i=(sy*w+sx)*4,j=y*stride+1;
   for(let x=0;x<m.p.width;x++,i+=step,j+=m.ch){
    if(rgba[i+3]!==255||m.ch===1&&(rgba[i]!==rgba[i+1]||rgba[i]!==rgba[i+2]))refuse('неверные цветовые компоненты JPEG');
    rows[j]=rgba[i];if(m.ch===3){rows[j+1]=rgba[i+1];rows[j+2]=rgba[i+2]}
   }
  }
  return {bytes:attachTIFFMetadata(new Uint8Array(e.memory.buffer,q,len),m),source:{raw:rows,stride}};
 }finally{if(q)e.blood_free(q,cap);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export async function pilotJPEGTIFF(input,policy,options={},init,report=()=>{}){
 const m=checkJPEGTIFF(input,policy,options);report('Blood: JPEG → TIFF без повторного JPEG-сжатия');
 const {bytes,source}=nativeJPEGTIFF(await init('jpegtiff'),input,m);
 if(bytes.length>MAX_RESULTS||bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))refuse('лимит результата');
 const v=verifyTIFFSamples(bytes,m,8,source);
 return {bytes,mime:'image/tiff',width:m.p.width,height:m.p.height,metadata:{sourceDpi:round(m.dpi),outputDpi:round(v.dpi),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-jpegtiff',note:'Blood: JPEG → TIFF '+(v.compression===8?'Deflate':'без сжатия')+', без промежуточного PNG. Все '+v.samples.toLocaleString('ru-RU')+' декодированных цветовых сэмплов, ориентация, DPI и ICC проверены. Исходный JPEG не изменён.'}};
}
