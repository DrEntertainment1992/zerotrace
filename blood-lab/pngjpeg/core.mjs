// Preservation-first native PNG -> JPEG pilot. Only a narrowly checked RGB,
// RGBA, grayscale or grayscale+alpha PNG enters the codec. HDR uses the
// existing, explicitly authorized 16-bit-to-SDR preparation before encoding.
import {parsePNG,pngICC,dpiOf,decodeRows} from '../../png-depth.mjs';
import {readPNGExif} from '../../png-exif.mjs';
import {prepareHDRRasterAuto,describeHDRRaster} from '../../hdr-convert.mjs?v=0184';
import {jpegMetadata} from '../jpeg/png-convert.mjs';
import {bloodDecode,inspectJPEG} from '../jpeg/core.mjs';
import {planSize,MAX_RESULTS} from '../../formats.js';
export const PNGJPEG_HASH='ee89be29250c5cfa77a69c5efdce460befb922545dcfe0e7142cb947f1f824aa';
export async function makeBloodPNGJPEG(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==PNGJPEG_HASH)throw Error('Неверная контрольная сумма Blood PNG/JPEG.');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)throw Error('Неожиданные импорты Blood PNG/JPEG.');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
const MiB=1048576;
const equal=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const ascii=(a,p,n)=>String.fromCharCode(...a.subarray(p,p+n));
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const close=(a,b)=>!a&&!b||!!a&&!!b&&Math.abs(a.x-b.x)<=.06&&Math.abs(a.y-b.y)<=.06;
const numeric=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
function refuse(msg){throw Error('Blood PNG → JPEG: '+msg)}
function join(parts){const out=new Uint8Array(parts.reduce((n,a)=>n+a.length,0));let pos=0;for(const a of parts){out.set(a,pos);pos+=a.length}return out}
function verifyProfile(icc){
 if(!icc)return;
 if(icc.length<132||view(icc).getUint32(0)!==icc.length||ascii(icc,36,4)!=='acsp'||ascii(icc,16,4)!=='RGB '||![2,4].includes(icc[8])||!['mntr','scnr','spac'].includes(ascii(icc,12,4))||!['XYZ ','Lab '].includes(ascii(icc,20,4)))refuse('неподдерживаемый ICC');
 const d=view(icc),n=d.getUint32(128);if(n>4096||132+12*n>icc.length)refuse('таблица ICC повреждена');
 for(let i=0;i<n;i++){const pos=132+12*i,off=d.getUint32(pos+4),size=d.getUint32(pos+8);if(off<132+12*n||off%4||size<8||off+size>icc.length)refuse('тег ICC повреждён');}
}
export function checkPNG8(bytes,p=parsePNG(bytes)){
 if(p.depth!==8||p.interlace!==0||![0,2,4,6].includes(p.color)||!p.width||!p.height||p.width>8192||p.height>8192||p.width*p.height>4_000_000)refuse('неподдерживаемый 8-битный растр');
 const allowed=new Set(['IHDR','IDAT','IEND','iCCP','sRGB','gAMA','cHRM','pHYs','eXIf','tEXt','iTXt','zTXt','tIME','bKGD','sBIT']);
 const singleton=new Map();let idat=false,after=false,total=8;
 for(const c of p.list){
  total+=c.raw.length;
  if(!allowed.has(c.type))refuse('непроверенный блок '+c.type);
  if(c.type==='IDAT'){if(after)refuse('непоследовательный IDAT');idat=true;continue;}
  if(idat)after=true;
  if(!['tEXt','iTXt','zTXt'].includes(c.type)){if(singleton.has(c.type))refuse('повтор блока '+c.type);singleton.set(c.type,c.data)}
  if(idat&&!['IEND','tEXt','iTXt','zTXt','tIME'].includes(c.type))refuse('метаданные после IDAT');
 }
 if(!idat||total!==bytes.length||p.list.at(-1)?.type!=='IEND'||p.list.at(-1)?.data.length!==0)refuse('структура PNG повреждена');
 const icc=pngICC(p),srgb=singleton.get('sRGB'),gamma=singleton.get('gAMA'),chrom=singleton.get('cHRM');
 if(icc&&srgb||srgb&&(srgb.length!==1||srgb[0]>3))refuse('неоднозначное цветовое кодирование');
 if(icc&&[0,4].includes(p.color))refuse('серый ICC нельзя прикреплять к RGB JPEG');
 verifyProfile(icc);
 if(gamma&&(gamma.length!==4||!icc&&Math.abs(view(gamma).getUint32(0)-45455)>100))refuse('непроверенная гамма');
 if(chrom&&(chrom.length!==32||!icc&&[31270,32900,64000,33000,30000,60000,15000,6000].some((v,i)=>Math.abs(view(chrom).getUint32(i*4)-v)>100)))refuse('непроверенные основные цвета');
 const sig=singleton.get('sBIT');if(sig&&sig.some(v=>v!==8))refuse('нестандартная значащая разрядность');
 let dpi=dpiOf(p),phys=singleton.get('pHYs'),exif=singleton.get('eXIf');
 if(phys&&(phys.length!==9||phys[8]>1||phys[8]===1&&(!view(phys).getUint32(0)||!view(phys).getUint32(4))))refuse('некорректный pHYs');
 if(exif){const d=readPNGExif(exif).dpi;if(dpi&&d&&!close(dpi,d))refuse('конфликт DPI');dpi=dpi||d;}
 // JFIF can only store integer DPI. Ordinary PNG policy stays strict.
 let outputDpi=null;
 if(dpi){outputDpi={x:Math.round(dpi.x),y:Math.round(dpi.y)};if(!close(dpi,outputDpi)||outputDpi.x<1||outputDpi.y<1||outputDpi.x>65535||outputDpi.y>65535)refuse('JPEG не передаст исходный DPI');}
 return {p,icc,dpi,outputDpi};
}
export function encodeNativeJPEG(e,png,w,h,quality=90,subsampling=0){
 if(w<1||h<1||w*h>4_000_000||png.length>16*MiB||quality<1||quality>100)refuse('лимит растра');
 const cap=Math.min(32*MiB,6*w*h+65536),p=e.blood_alloc(png.length,16)>>>0;
 if(!p)refuse('память');let q=0;
 try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||q+cap>e.memory.buffer.byteLength||p+png.length>e.memory.buffer.byteLength)refuse('память');
  new Uint8Array(e.memory.buffer,p,png.length).set(png);
  const t=performance.now(),n=e.png_to_jpeg(p,png.length,w,h,quality,subsampling,q,cap),ms=performance.now()-t;
  if(n<=0||n>cap)refuse('кодирование '+n);
  return {bytes:new Uint8Array(e.memory.buffer,q,n).slice(),ms};
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,png.length)}
}
export function addJPEGMetadata(raw,m){
 // Upstream emits a complete JFIF header with no private metadata.
 // Validate the header and replace only its density fields, adding exact
 // ICC_PROFILE APP2 segments with standard segment length bounds.
 if(raw.length<22||raw[0]!==255||raw[1]!==216||raw[2]!==255||raw[3]!==224||raw[4]!==0||raw[5]!==16||ascii(raw,6,5)!=='JFIF\0'||raw[11]!==1||raw[18]||raw[19])refuse('неизвестный JFIF');
 const header=Uint8Array.from(raw.subarray(0,20)),d=view(header);header[13]=m.outputDpi?1:0;d.setUint16(14,m.outputDpi?.x||1);d.setUint16(16,m.outputDpi?.y||1);
 const parts=[header];
 if(m.icc){
  const max=65519,n=Math.ceil(m.icc.length/max);if(n>255)refuse('ICC слишком большой');
  const label=new TextEncoder().encode('ICC_PROFILE\0');
  for(let i=0;i<n;i++){const a=m.icc.subarray(i*max,(i+1)*max),seg=new Uint8Array(a.length+18),v=view(seg);seg[0]=255;seg[1]=226;v.setUint16(2,a.length+16);seg.set(label,4);seg[16]=i+1;seg[17]=n;seg.set(a,18);parts.push(seg);}
 }
 parts.push(raw.subarray(20));return join(parts);
}
export function jpegPSNR(p,rgba){
 const rows=decodeRows(p),gray=p.color===0||p.color===4,alpha=p.color===4||p.color===6,ch=rows.ch;
 if(rgba.length!==4*p.width*p.height)refuse('размер результата');
 let mse=0,max=0;
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
  const i=y*rows.stride+1+x*ch,j=(y*p.width+x)*4,a=alpha?rows.raw[i+ch-1]:255;
  if(rgba[j+3]!==255)refuse('JPEG с прозрачностью');
  for(let c=0;c<3;c++){const s=rows.raw[i+(gray?0:c)],v=Math.round((s*a+255*(255-a))/255),delta=v-rgba[j+c];mse+=delta*delta;max=Math.max(max,Math.abs(delta));}
 }
 return {psnr:mse===0?Infinity:10*Math.log10(255*255/(mse/(p.width*p.height*3))),max};
}
export function eligiblePNGJPEG(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='PNG'&&target==='JPEG'&&file.size>0&&file.size<=8*MiB&&!options.resize&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=4_000_000;
}
export async function pilotPNGJPEG(input,policy,options={},init,report=()=>{}){
 if(input.length<29||input.length>8*MiB)refuse('размер файла');
 const original=parsePNG(input);if(8+original.list.reduce((n,c)=>n+c.raw.length,0)!==input.length)refuse('данные после IEND');planSize(original,options,policy);
 // Extra workspace for compressed input, 16-bit preparation, PNG decoder,
 // encode and independent quality measurement. Retain the existing path on
 // tighter budgets; explicit consent never bypasses the policy.
 const pixels=original.width*original.height;
 if(pixels>4_000_000||32*pixels+input.length+32*MiB>policy.budget)refuse('лимит памяти');
 let prepared=null,bytes=input;
 if(original.depth===16){
  if(options.allowHDRRaster!==true)refuse('требуется подтверждение совместимости');
  report('Подготовка SDR-копии без изменения исходника');
  prepared=await prepareHDRRasterAuto(input,'JPEG',{allowLoss:true,mobile:!!policy.mobile,policy,options,init});bytes=prepared.bytes;
 }
 const m=checkPNG8(bytes,prepared?undefined:original);
 if(32*pixels+bytes.length+input.length+3*(m.icc?.length||0)+32*MiB>policy.budget)refuse('лимит памяти');
 const q=Math.max(1,Math.min(100,Math.round((Number(options.quality)||.9)*100)));
 report('Blood: чтение PNG и кодирование JPEG');
 const e=await init('pngjpeg'),raw=encodeNativeJPEG(e,bytes,m.p.width,m.p.height,q,0),jpeg=addJPEGMetadata(raw.bytes,m);
 if(jpeg.length>MAX_RESULTS||jpeg.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS)||jpeg.length>8*MiB)refuse('лимит результата');
 const j=jpegMetadata(jpeg);if(j.width!==m.p.width||j.height!==m.p.height||j.orientation!==1||!equal(m.icc,j.icc)||!close(m.outputDpi,j.dpi))refuse('метаданные результата не совпали');
 // Open the real JPEG and compare against an independent reconstruction of
 // the source PNG with white alpha matte. JPEG is inherently lossy; block
 // outputs below a conservative per-quality PSNR threshold.
 const decoded=bloodDecode(e,jpeg,inspectJPEG(jpeg)),score=jpegPSNR(m.p,decoded.pixels);
 const min=q>=100?38:q>=90?30:24;if(score.psnr<min||score.max>120)refuse('проверка качества');
 let r={bytes:jpeg,mime:'image/jpeg',width:j.width,height:j.height,metadata:{sourceDpi:numeric(m.dpi),outputDpi:numeric(j.dpi),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,engine:'blood-png-jpeg',quality: q,note:'Blood: PNG → JPEG (4:4:4), проверены размеры, DPI и ICC. JPEG использует сжатие с потерями.'}};
 if(prepared){r=describeHDRRaster(r,prepared);r.metadata.note='Blood: кодирование JPEG из подготовленного 8-битного PNG. '+r.metadata.note;}
 return r;
}
