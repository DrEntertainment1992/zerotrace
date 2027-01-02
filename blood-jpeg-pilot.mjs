// Narrow, local-only pilot for the existing converter. Unsupported or ambiguous
// inputs do not enter Blood; the ordinary ImageMagick path remains authoritative.
import {inspectJPEG,MAX_BYTES,MAX_PIXELS,makeBloodJPEG} from './blood-lab/jpeg/core.mjs';
import {jpegMetadata,bloodPNG} from './blood-lab/jpeg/png-convert.mjs';
import {makeBloodRaster,nativeBloodPNG} from './blood-lab/raster/core.mjs?v=0179';
import {planSize,MAX_RESULTS} from './formats.js';
const MiB=1048576;
const ascii=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n));
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
function reject(why){throw Error('Blood pilot: '+why)}
// Independently scan every marker and entropy-coded scan, not just SOF.
// Reject trailing multi-image/gain-map data and metadata that is not understood.
export function checkPilotJPEG(bytes){
 const info=inspectJPEG(bytes);let p=2,sof=false,sos=0,ended=false,jfif=false,exif=false,scan=false,markers=0;
 while(p<bytes.length){
  if(scan){
   // Find a real marker; byte stuffing and restart markers belong to the scan.
   let start=p;
   while(p<bytes.length){
    if(bytes[p++]!==255)continue;
    let q=p;while(bytes[q]===255)q++;const m=bytes[q];
    if(m===0||m>=208&&m<=215){p=q+1;continue}
    p--;scan=false;break;
   }
   if(scan||p<=start&&p>=bytes.length)reject('нет EOI');
  }
  if(bytes[p++]!==255)reject('повреждён маркер');
  while(bytes[p]===255)p++;
  const m=bytes[p++];if(++markers>4096)reject('слишком много маркеров');
  if(m===217){ended=true;break;}
  if(![192,194,196,219,221,218,224,225,226,254].includes(m))reject('непроверенный маркер '+m);
  const n=bytes[p]*256+bytes[p+1],q=p+2,end=p+n;
  if(!Number.isFinite(n)||n<2||end>bytes.length)reject('повреждён сегмент');
  if(m===192||m===194){
   if(sof||sos||n<8)reject('повторный SOF');sof=true;
   const ch=bytes[q+5];if(![1,3].includes(ch)||n!==8+3*ch)reject('цветовые компоненты');
   for(let i=0;i<ch;i++){const k=q+6+3*i,sv=bytes[k+1],h=sv>>4,v=sv&15;
    if(bytes[k]!==i+1||!h||!v||h>2||v>2||bytes[k+2]>3)reject('нестандартная цветовая разметка');
    // Known 4:4:4, 4:2:2, 4:2:0 and gray, no unusual sampling.
    if(i>0&&sv!==0x11||ch===1&&sv!==0x11)reject('нестандартная дискретизация');
   }
  }
  if(m===224){
   if(sos||jfif||n<16||ascii(bytes,q,5)!=='JFIF\0'||bytes[q+5]!==1||n!==16+3*bytes[q+12]*bytes[q+13])reject('неизвестный APP0');jfif=true;
  }
  if(m===225){if(sos||exif||n<8||ascii(bytes,q,6)!=='Exif\0\0')reject('XMP/неизвестный APP1');exif=true}
  if(m===226){if(sos||n<17||ascii(bytes,q,12)!=='ICC_PROFILE\0')reject('MPF/HDR/неизвестный APP2')}
  if(m===254&&sos)reject('метаданные после начала сканов');
  if(m===218){
   if(!sof||n<6||++sos>128)reject('повреждён SOS');
   const ch=bytes[q];if(ch<1||ch>3||n!==6+2*ch)reject('неизвестные компоненты скана');
   scan=true;
  }
  p=end;
 }
 if(!ended||p!==bytes.length||!sof||!sos||!jfif&&!exif)reject('нет однозначного полного JFIF/EXIF JPEG');
 const meta=jpegMetadata(bytes);
 if(exif&&!meta.icc)reject('EXIF без однозначного ICC');
 if(meta.width!==info.width||meta.height!==info.height)reject('не совпал размер');
 // Never invent a colour profile; verify the ICC header and tag bounds.
 if(meta.icc){const a=meta.icc,d=new DataView(a.buffer,a.byteOffset,a.byteLength);if(a.length<132||![2,4].includes(a[8])||!['mntr','scnr','spac'].includes(ascii(a,12,4))||!['XYZ ','Lab '].includes(ascii(a,20,4)))reject('непроверенный тип ICC');
  const count=d.getUint32(128);if(count>4096||132+12*count>a.length)reject('некорректная таблица ICC');
  for(let i=0;i<count;i++){const pos=132+12*i,off=d.getUint32(pos+4),size=d.getUint32(pos+8);if(off<132+12*count||off%4||size<8||off+size>a.length)reject('некорректный тег ICC')}
 }
 return meta;
}
export function eligiblePilot(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='JPEG'&&target==='PNG'&&file.size>0&&file.size<=MAX_BYTES&&!options.resize&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX_PIXELS;
}
const rounded=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export async function loadPilotCodec(kind){
 const native=kind==='raster';
 const response=await fetch(new URL(native?'./blood-lab/raster/raster.wasm?v=0179':'./blood-lab/jpeg/jpeg.wasm?v=0173',import.meta.url),{credentials:'omit',cache:'force-cache'});
 if(!response.ok)reject('локальный WASM недоступен');
 return native?makeBloodRaster(await response.arrayBuffer()):makeBloodJPEG(await response.arrayBuffer());
}
export async function pilotPNG(bytes,policy,options={},init=loadPilotCodec,report=()=>{}){
 const m=checkPilotJPEG(bytes);
 planSize({width:m.width,height:m.height},options,policy);
 if(25*m.width*m.height+bytes.length+32*MiB>policy.budget)reject('лимит памяти');
 // New codec allocates its encoder scratch buffers inside WASM. The proven
 // decoder + JS encoder remains an alternative on tighter memory budgets.
 const kind=32*m.width*m.height+bytes.length+3*(m.icc?.length||0)+32*MiB<=policy.budget?'raster':'jpeg';
 report(kind==='raster'?'Blood: декодирование JPEG и кодирование PNG':'Blood: декодирование JPEG; совместимая запись PNG');
 const e=await init(kind),native=kind==='raster'&&typeof e.encode_png==='function'&&typeof e.compress_icc==='function';
 const r=native?nativeBloodPNG(e,bytes):bloodPNG(e,bytes);
 if(r.bytes.length>MAX_RESULTS||r.bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))reject('лимит результата');
 if(r.width!==m.w||r.height!==m.h||!same(m.icc,r.icc))reject('не совпали исходные метаданные');
 return {bytes:r.bytes,mime:'image/png',width:r.width,height:r.height,metadata:{sourceDpi:rounded(r.sourceDpi),outputDpi:rounded(r.dpi),iccPresent:!!r.icc,iccPreserved:r.icc?true:null,profileBytes:r.icc?.length||0,sourceDepth:8,engine:native?'blood-raster':'blood-jpeg',note:native?'Blood: JPEG → PNG, сжатие пикселей и ICC выполнены в Blood; проверены каждый пиксель, DPI и ICC.':'Blood + fflate: PNG без потери декодированных пикселей; проверены размеры, DPI и ICC.'}};
}
