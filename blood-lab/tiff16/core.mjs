// Lossless 16-bit SDR PNG -> TIFF. Blood writes native 16-bit Deflate strips.
// JS carries physical resolution and the exact declared ICC, then independently
// inflates every strip and compares every sample with the input PNG.
import {parsePNG,inspect16,decodeRows} from '../../png-depth.mjs';
import {standardSRGB} from '../../srgb-reference.js';
import {Unzlib} from '../../vendor/fflate/fflate.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
export const TIFF16_HASH='38bdacb8ddaba91f02cb97eb3af9b02b72096aa315cccac14fbed5836d4ba1e1';
export async function makeBloodTIFF16(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==TIFF16_HASH)throw Error('Неверная контрольная сумма Blood TIFF16.');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)throw Error('Неожиданные импорты Blood TIFF16.');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
const MiB=1048576,MAX=4_000_000;
const equal=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const ascii=(a,p,n)=>String.fromCharCode(...a.subarray(p,p+n));
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const rounded=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
const near=(a,b)=>!a&&!b||!!a&&!!b&&Math.abs(a.x-b.x)<=.0001&&Math.abs(a.y-b.y)<=.0001;
function refuse(s){throw Error('Blood TIFF16: '+s)}
export function eligibleTIFF16(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='PNG'&&target==='TIFF'&&file.size>0&&file.size<=8*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function verifyICC(icc){
 if(!icc)return;
 if(icc.length<132||view(icc).getUint32(0)!==icc.length||ascii(icc,16,4)!=='RGB '||ascii(icc,36,4)!=='acsp'||![2,4].includes(icc[8])||!['mntr','scnr','spac'].includes(ascii(icc,12,4))||!['XYZ ','Lab '].includes(ascii(icc,20,4)))refuse('неподходящий ICC');
 const d=view(icc),n=d.getUint32(128);if(n>4096||132+12*n>icc.length)refuse('таблица ICC повреждена');
 for(let i=0;i<n;i++){const pos=132+12*i,off=d.getUint32(pos+4),size=d.getUint32(pos+8);if(off<132+12*n||off%4||size<8||off+size>icc.length)refuse('тег ICC повреждён');}
}
export function checkTIFF16Input(bytes,policy,options={}){
 if(bytes.length>8*MiB)refuse('размер входного файла');
 const p=parsePNG(bytes),c=inspect16(p,true),ch=({0:1,2:3,4:2,6:4})[p.color];
 if(!ch||p.width*p.height>MAX||c.cicp)refuse('для HDR/cICP пока нет проверенного способа сохранить цвет в TIFF; используйте PDF/PNG');
 if(c.transparent)refuse('цветовой ключ прозрачности требует отдельной проверки');
 const allowed=new Set(['IHDR','IDAT','IEND','iCCP','sRGB','gAMA','cHRM','pHYs','eXIf','tEXt','iTXt','zTXt','tIME','bKGD','sBIT']);
 let idat=false,after=false,total=8;const seen=new Map();
 for(const a of p.list){
  total+=a.raw.length;if(!allowed.has(a.type))refuse('непроверенный блок '+a.type);
  if(a.type==='IDAT'){if(after)refuse('непоследовательный IDAT');idat=true;continue;}
  if(idat)after=true;
  if(!['tEXt','iTXt','zTXt'].includes(a.type)){if(seen.has(a.type))refuse('повтор блока '+a.type);seen.set(a.type,a.data);}
  if(idat&&!['IEND','tEXt','iTXt','zTXt','tIME'].includes(a.type))refuse('метаданные после IDAT');
 }
 if(!idat||total!==bytes.length||p.list.at(-1)?.type!=='IEND'||p.list.at(-1)?.data.length!==0)refuse('структура PNG повреждена');
 const srgb=seen.get('sRGB'),gamma=seen.get('gAMA'),chrom=seen.get('cHRM'),sbit=seen.get('sBIT'),phys=seen.get('pHYs');
 if(c.profile&&srgb||srgb&&(srgb.length!==1||srgb[0]>3))refuse('неоднозначный цвет');
 if(sbit&&(sbit.length!==ch||sbit.some(v=>v!==16)))refuse('нестандартная значащая разрядность');
 if(phys&&(phys.length!==9||phys[8]>1||phys[8]===0||!view(phys).getUint32(0)||!view(phys).getUint32(4)))refuse('пропорции или DPI не подтверждены');
 if(!c.profile&&!srgb&&(gamma||chrom))refuse('цветовая гамма без однозначного ICC');
 let icc=c.profile,assigned=false;
 if(srgb){if([0,4].includes(p.color))refuse('серый sRGB требует совместимого серого профиля');icc=standardSRGB();assigned=true;}
 verifyICC(icc);
 planSize(p,{},policy);
 // Extra accounting for the native source, encoder output/scratch, metadata
 // attachment and independent full PNG verification.
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(Math.max(32,5*2*ch)*p.width*p.height+bytes.length+3*(icc?.length||0)+32*MiB+retained>policy.budget)refuse('лимит памяти');
 return {p,ch,dpi:c.dpi,icc,assigned};
}
function stripData(bytes,offset,length){if(offset<8||length<1||offset+length>bytes.length)refuse('некорректная полоса TIFF');return bytes.subarray(offset,offset+length);}
function readIFD(bytes){
 const d=view(bytes);if(bytes.length<14||ascii(bytes,0,2)!=='MM'||d.getUint16(2)!==42)refuse('неизвестный TIFF');
 const off=d.getUint32(4);if(off<8||off+2>bytes.length)refuse('повреждён IFD');
 const count=d.getUint16(off),end=off+2+count*12;if(count<10||count>32||end+4>bytes.length||d.getUint32(end)!==0)refuse('некорректная структура IFD');
 let last=0;const tags=new Map();
 for(let i=0;i<count;i++){
  const at=off+2+i*12,tag=d.getUint16(at),type=d.getUint16(at+2),n=d.getUint32(at+4),size=({3:2,4:4,5:8,7:1})[type];
  if(tag<=last||!n||!size||n*size>8*MiB)refuse('непроверенный TIFF-тег');last=tag;
  const pos=n*size<=4?at+8:d.getUint32(at+8);if(pos<8||pos+n*size>bytes.length)refuse('повреждён TIFF-тег');
  tags.set(tag,{tag,type,n,at,pos,bytes:bytes.subarray(pos,pos+n*size),entry:bytes.subarray(at,at+12)});
 }
 const allowed=[256,257,258,259,262,273,277,278,279,282,283,284,296,317,338,34675];
 if([...tags.keys()].some(t=>!allowed.includes(t)))refuse('непроверенный TIFF-тег');
 const values=(tag,type)=>{const a=tags.get(tag);if(!a||a.type!==type)refuse('отсутствует TIFF-тег '+tag);const b=view(a.bytes);return Array.from({length:a.n},(_,i)=>type===3?b.getUint16(2*i):b.getUint32(4*i));};
 const one=(tag,type)=>{const a=values(tag,type);if(a.length!==1)refuse('неверный TIFF-тег '+tag);return a[0]};
 return {d,off,tags,values,one};
}
function resolution(t){
 const unit=t.one(296,3);if(unit===1)return null;if(unit!==2)refuse('неизвестная единица TIFF');
 const read=tag=>{const a=t.tags.get(tag);if(!a||a.type!==5||a.n!==1)refuse('неверная плотность TIFF');const d=view(a.bytes),n=d.getUint32(0),d2=d.getUint32(4);if(!n||!d2)refuse('неверная плотность TIFF');return n/d2;};
 return {x:read(282),y:read(283)};
}
function rational(v){
 const den=10000,num=Math.round(v*den);
 if(!Number.isSafeInteger(num)||num<=0)refuse('плотность вне диапазона');
 let a=num,b=den;while(b)[a,b]=[b,a%b];
 const n=num/a,d=den/a;if(n>0xffffffff||d>0xffffffff)refuse('плотность вне диапазона');
 const out=new Uint8Array(8),ov=view(out);ov.setUint32(0,n);ov.setUint32(4,d);return out;
}
export function attachTIFFMetadata(raw,m){
 const t=readIFD(raw);if(t.tags.has(34675)||resolution(t)!==null)refuse('неожиданные исходные теги TIFF');
 // The native encoder emits only baseline tags and no profile. Patch
 // existing density rationals; append a single new tag directory for ICC.
 let out;
 if(m.icc){
  const n=t.tags.size+1,ifd=(raw.length+1)&~1,iccOff=ifd+2+12*n+4;
  out=new Uint8Array(iccOff+m.icc.length);out.set(raw);const d=view(out);
  d.setUint32(4,ifd);d.setUint16(ifd,n);
  let k=0;for(const old of t.tags.values())out.set(old.entry,ifd+2+12*k++);
  const at=ifd+2+12*k;d.setUint16(at,34675);d.setUint16(at+2,7);d.setUint32(at+4,m.icc.length);d.setUint32(at+8,iccOff);d.setUint32(at+12,0);out.set(m.icc,iccOff);
 }else out=Uint8Array.from(raw);
 if(m.dpi){
  const current=readIFD(out),unit=current.tags.get(296);
  out.set(rational(m.dpi.x),current.tags.get(282).pos);out.set(rational(m.dpi.y),current.tags.get(283).pos);view(out).setUint16(unit.pos,2);
 }
 return out;
}
export function verifyTIFF16(bytes,m){return verifyTIFFSamples(bytes,m,16)}
export function verifyTIFFSamples(bytes,m,depth,referenceRows=null){
 if(![8,16].includes(depth)||m.p.depth!==depth)refuse('неверная разрядность');
 const t=readIFD(bytes),w=t.one(256,4),h=t.one(257,4),ch=t.one(277,3),rps=t.one(278,4),alpha=[4,6].includes(m.p.color),compression=t.one(259,3);
 if(w!==m.p.width||h!==m.p.height||ch!==m.ch||!rps||t.one(284,3)!==1||(compression!==8&&!(referenceRows&&depth===8&&compression===1))||t.one(262,3)!==([0,4].includes(m.p.color)?1:2))refuse('геометрия TIFF не совпала');
 const predictor=t.tags.has(317)?t.one(317,3):1;
 if(t.tags.has(317)&&!(referenceRows&&depth===8&&compression===8&&predictor===2))refuse('непроверенный TIFF predictor');
 const bps=t.values(258,3);if(bps.length!==ch||bps.some(n=>n!==depth))refuse('TIFF не '+depth+' бит');
 if(alpha?t.one(338,3)!==2:t.tags.has(338))refuse('альфа изменена');
 const icc=t.tags.get(34675);if(icc&&icc.type!==7||!equal(icc?.bytes||null,m.icc)||!near(resolution(t),m.dpi))refuse('DPI или ICC изменены');
 const offsets=t.values(273,4),lengths=t.values(279,4),strips=Math.ceil(h/rps);if(offsets.length!==strips||lengths.length!==strips)refuse('неверное количество полос TIFF');
 const rowBytes=w*ch*(depth/8),source=referenceRows||decodeRows(m.p);
 if(source.stride!==rowBytes+1||source.raw.length!==source.stride*h)refuse('неверный эталонный растр');
 let maxEnd=0;
 for(let s=0;s<strips;s++){
  const src=stripData(bytes,offsets[s],lengths[s]);if(offsets[s]<maxEnd)refuse('перекрывающиеся полосы');maxEnd=offsets[s]+lengths[s];
  const y0=s*rps,nrows=Math.min(rps,h-y0),expected=nrows*rowBytes;let used=0,ended=false;
  const compare=(data,final)=>{
   if(used+data.length>expected)refuse('слишком большая полоса');
   let at=0;while(at<data.length){const y=Math.floor(used/rowBytes),x=used%rowBytes,take=Math.min(rowBytes-x,data.length-at),base=(y0+y)*source.stride+1+x;
    if(predictor===2){
     for(let i=0;i<take;i++){const expected=x+i<ch?source.raw[base+i]:(source.raw[base+i]-source.raw[base+i-ch])&255;if(data[at+i]!==expected)refuse('изменён '+depth+'-битный сэмпл predictor');}
    }else for(let i=0;i<take;i++)if(data[at+i]!==source.raw[base+i])refuse('изменён '+depth+'-битный сэмпл');
    at+=take;used+=take;
   }
   ended=ended||final;
  };
  if(compression===1)compare(src,true);
  else {const decoder=new Unzlib(compare);for(let q=0;q<src.length;q+=4096)decoder.push(src.subarray(q,Math.min(src.length,q+4096)),q+4096>=src.length);}
  if(!ended||used!==expected)refuse('неполная полоса TIFF');
 }
 return {icc:icc?.bytes||null,dpi:resolution(t),samples:w*h*ch,compression,predictor};
}
export function nativeTIFF16(e,bytes,m,metadata=false){
 const {width:w,height:h}=m.p,raw=w*h*m.ch*2,cap=Math.min(40*MiB,Math.ceil(raw*1.02)+MiB);
 const p=e.blood_alloc(bytes.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let q=0;try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||p+bytes.length>e.memory.buffer.byteLength||q+cap>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,bytes.length).set(bytes);
  const n=e.png16_to_tiff(p,bytes.length,w,h,m.ch,q,cap);if(n<=0||n>cap)refuse('кодирование '+n);
  const encoded=new Uint8Array(e.memory.buffer,q,n);return metadata?attachTIFFMetadata(encoded,m):encoded.slice();
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,bytes.length)}
}
export async function pilotTIFF16(bytes,policy,options={},init,report=()=>{}){
 const m=checkTIFF16Input(bytes,policy,options);
 report('Blood: TIFF 16 бит без потери точности');
 const e=await init('tiff16'),tiff=nativeTIFF16(e,bytes,m,true);
 if(tiff.length>MAX_RESULTS||tiff.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))refuse('лимит результата');
 const verification=verifyTIFF16(tiff,m);
 return {bytes:tiff,mime:'image/tiff',width:m.p.width,height:m.p.height,metadata:{sourceDpi:rounded(m.dpi),outputDpi:rounded(verification.dpi),iccPresent:!!m.icc,iccPreserved:m.icc&&!m.assigned?true:null,profileBytes:m.icc?.length||0,sourceDepth:16,outputDepth:16,engine:'blood-tiff16',iccAssigned:m.assigned,note:'Blood: TIFF 16 бит без потерь. Проверены все '+verification.samples.toLocaleString('ru-RU')+' цветовых сэмплов, DPI и ICC.'+(m.assigned?' Встроен стандартный sRGB согласно исходной декларации.':'')+' Исходный файл не изменён.'}};
}
