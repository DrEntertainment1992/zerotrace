// Preservation-first native PNG8 -> TIFF8. Shared independent TIFF strip
// verification and metadata attachment; the TIFF16 path remains unchanged.
import {parsePNG,pngICC,dpiOf} from '../../png-depth.mjs';
import {readPNGExif} from '../../png-exif.mjs';
import {standardSRGB} from '../../srgb-reference.js';
import {attachTIFFMetadata,verifyICC,verifyTIFFSamples} from '../tiff16/core.mjs?v=0194';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood TIFF8: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export const TIFF8_HASH='f6a7f19512db3eb5dbce9dc491fbc4ea637775da0614bd7e4fed7fc03987491b';
export async function makeBloodTIFF8(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==TIFF8_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleTIFF8(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='PNG'&&target==='TIFF'&&file.size>0&&file.size<=8*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkTIFF8Input(bytes,policy,options={}){
 if(bytes.length>8*MiB)fail('размер входного файла');
 const p=parsePNG(bytes),ch=({0:1,2:3,4:2,6:4})[p.color];
 if(p.depth!==8||p.interlace!==0||!ch||!p.width||!p.height||p.width>8192||p.height>8192||p.width*p.height>MAX)fail('неподдерживаемый 8-битный растр');
 const allowed=new Set(['IHDR','IDAT','IEND','iCCP','sRGB','gAMA','cHRM','pHYs','eXIf','tEXt','iTXt','zTXt','tIME','bKGD','sBIT']);
 const seen=new Map();let idat=false,after=false,total=8;
 for(const a of p.list){
  total+=a.raw.length;if(!allowed.has(a.type))fail('непроверенный блок '+a.type);
  if(a.type==='IDAT'){if(after)fail('непоследовательный IDAT');idat=true;continue;}
  if(idat)after=true;
  if(!['tEXt','iTXt','zTXt'].includes(a.type)){if(seen.has(a.type))fail('повтор блока '+a.type);seen.set(a.type,a.data);}
  if(idat&&!['IEND','tEXt','iTXt','zTXt','tIME'].includes(a.type))fail('метаданные после IDAT');
 }
 if(!idat||total!==bytes.length||p.list.at(-1)?.type!=='IEND'||p.list.at(-1)?.data.length!==0)fail('структура PNG повреждена');
 const srgb=seen.get('sRGB'),gamma=seen.get('gAMA'),chrom=seen.get('cHRM'),sbit=seen.get('sBIT'),phys=seen.get('pHYs'),exif=seen.get('eXIf');
 let icc=pngICC(p),assigned=false,dpi=dpiOf(p);
 if(icc&&srgb||srgb&&(srgb.length!==1||srgb[0]>3))fail('неоднозначный цвет');
 if(sbit&&(sbit.length!==ch||sbit.some(v=>v!==8)))fail('нестандартная значащая разрядность');
 if(phys&&(phys.length!==9||phys[8]!==1||!view(phys).getUint32(0)||!view(phys).getUint32(4)))fail('пропорции или DPI не подтверждены');
 if(exif){const d=readPNGExif(exif).dpi;if(dpi&&d&&(Math.abs(d.x-dpi.x)>.06||Math.abs(d.y-dpi.y)>.06))fail('конфликт DPI');dpi=dpi||d}
 if(!icc&&!srgb&&(gamma||chrom))fail('цветовая гамма без однозначного ICC');
 if(gamma&&(gamma.length!==4||!icc&&Math.abs(view(gamma).getUint32(0)-45455)>100))fail('непроверенная гамма');
 if(chrom&&(chrom.length!==32||!icc&&[31270,32900,64000,33000,30000,60000,15000,6000].some((v,i)=>Math.abs(view(chrom).getUint32(i*4)-v)>100)))fail('непроверенные основные цвета');
 if(srgb){if([0,4].includes(p.color))fail('серый sRGB требует совместимого профиля');icc=standardSRGB();assigned=true;}
 if(icc&&[0,4].includes(p.color))fail('ICC серого растра не проверен');verifyICC(icc);
 planSize(p,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(Math.max(28,6*ch)*p.width*p.height+bytes.length+3*(icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {p,ch,dpi,icc,assigned};
}
export function nativeTIFF8(e,input,m){
 const {width:w,height:h}=m.p,raw=w*h*m.ch,cap=Math.min(24*MiB,Math.ceil(raw*1.04)+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let q=0;try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||p+input.length>e.memory.buffer.byteLength||q+cap>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const n=e.png8_to_tiff(p,input.length,w,h,m.ch,q,cap);if(n<=0||n>cap)fail('кодирование '+n);
  return attachTIFFMetadata(new Uint8Array(e.memory.buffer,q,n),m);
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
}
export async function pilotTIFF8(input,policy,options={},init,report=()=>{}){
 const m=checkTIFF8Input(input,policy,options);report('Blood: TIFF 8 бит без потери точности');
 const result=nativeTIFF8(await init('tiff8'),input,m);
 if(result.length>MAX_RESULTS||result.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 const v=verifyTIFFSamples(result,m,8);
 return {bytes:result,mime:'image/tiff',width:m.p.width,height:m.p.height,metadata:{sourceDpi:round(m.dpi),outputDpi:round(v.dpi),iccPresent:!!m.icc,iccPreserved:m.icc&&!m.assigned?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-tiff8',iccAssigned:m.assigned,note:'Blood: TIFF 8 бит без потерь. Проверены все '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, DPI и ICC.'+(m.assigned?' Встроен стандартный sRGB согласно исходной декларации.':'')+' Исходный файл не изменён.'}};
}
