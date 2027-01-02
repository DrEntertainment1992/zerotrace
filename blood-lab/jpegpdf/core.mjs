// Direct JPEG-in-PDF. The existing 90/100% path preserves compressed samples;
// 75% (requested reduction), resize, HDR/unknown JPEG use the old codec.
import {checkPilotJPEG} from '../../blood-jpeg-pilot.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood JPEG PDF: '+s)};
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
const canonical=Uint8Array.of(255,216,255,224,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0);
const trimQuality=o=>o.quality==null||Math.abs(Number(o.quality)-.9)<1e-8||Number(o.quality)===1;
export const JPEG_PDF_HASH='0204187f100f4c40897defe86ddd75e24247bcc59a6679d8027d55216f1139f5';
export async function makeBloodJPEGPDF(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==JPEG_PDF_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleJPEGPDF(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='JPEG'&&target==='PDF'&&file.size>0&&file.size<=8*MiB&&trimQuality(options)&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function sanitizedJPEG(bytes){
 // Caller has already verified the full marker stream including EOI,
 // segment bounds, single frame, metadata before scans and component order.
 let pos=2;const parts=[canonical];
 while(pos<bytes.length){
  const start=pos;if(bytes[pos++]!==255)fail('маркер JPEG');
  while(bytes[pos]===255)pos++;
  const marker=bytes[pos++],len=bytes[pos]*256+bytes[pos+1],end=pos+len;
  if(!Number.isFinite(len)||len<2||end>bytes.length)fail('сегмент JPEG');
  if(marker===218){parts.push(bytes.subarray(start));break}
  if(marker===224){
   const u=bytes[pos+9],x=bytes[pos+10]*256+bytes[pos+11],y=bytes[pos+12]*256+bytes[pos+13];
   if(u===0&&x!==y)fail('несовместимое соотношение пикселей JFIF');
  }
  if(marker===225){
   // Unitless EXIF densities may describe a non-square pixel aspect. The
   // shared JPEG parser validates these tags structurally before this pass.
   const ex=bytes.subarray(pos+8,end),v=new DataView(ex.buffer,ex.byteOffset,ex.byteLength),le=v.getUint16(0)===0x4949,q=v.getUint32(4,le),n=v.getUint16(q,le);
   let unit=2,x,y;for(let i=0;i<n;i++){const a=q+2+i*12,t=v.getUint16(a,le);if(t===296)unit=v.getUint16(a+8,le);if(t===282||t===283){const p=v.getUint32(a+8,le),r=v.getUint32(p,le)/v.getUint32(p+4,le);if(t===282)x=r;else y=r}}
   if(unit===1&&(x!==undefined||y!==undefined)&&(!(x>0&&y>0)||Math.abs(x-y)>1e-8))fail('несовместимое соотношение пикселей EXIF');
  }
  if(![224,225,226,254].includes(marker))parts.push(bytes.subarray(start,end));
  pos=end;
 }
 const result=new Uint8Array(parts.reduce((n,a)=>n+a.length,0));let at=0;for(const p of parts){result.set(p,at);at+=p.length}return result;
}
export function checkJPEGPDF(input,policy,options={}){
 if(!trimQuality(options)||options.resize||options.pdfIcc||options.dpiOverride)fail('режим');
 const m=checkPilotJPEG(input),jpeg=sanitizedJPEG(input),dpi=m.dpi||{x:96,y:96};
 planSize({width:m.width,height:m.height},{},policy);
 const pw=Math.round(m.w*72/dpi.x*1000),ph=Math.round(m.h*72/dpi.y*1000);
 if(!Number.isSafeInteger(pw)||!Number.isSafeInteger(ph)||pw<100||ph<100||pw>14_400_000||ph>14_400_000)fail('физический размер PDF');
 const actual={x:m.w*72000/pw,y:m.h*72000/ph};
 if(Math.abs(actual.x-dpi.x)>.06||Math.abs(actual.y-dpi.y)>.06)fail('точность размера PDF');
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(14*m.width*m.height+6*input.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {...m,jpeg,dpi,sourceDpi:m.dpi,actual,pw,ph};
}
export function nativeJPEGPDF(e,input,m){
 const cap=input.length+(m.icc?.length||0)+4096;
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let ic=0,q=0;const len=m.icc?.length||0;
 try{
  if(len)ic=e.blood_alloc(len,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(len&&!ic||!q||Math.max(p+input.length,ic+len,q+cap)>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  if(len)new Uint8Array(e.memory.buffer,ic,len).set(m.icc);
  const n=e.jpeg_to_pdf(p,input.length,ic,len,m.width,m.height,m.components,m.orientation,m.pw,m.ph,q,cap);if(n<=0||n>cap)fail('кодирование '+n);
  return new Uint8Array(e.memory.buffer,q,n).slice();
 }finally{if(q)e.blood_free(q,cap);if(ic)e.blood_free(ic,len);e.blood_free(p,input.length)}
}
export function expectedMatrix(m){
 const a=m.pw/1000,b=m.ph/1000;
 return ({2:[-a,0,0,b,a,0],3:[-a,0,0,-b,a,b],4:[a,0,0,-b,0,b],5:[0,-b,-a,0,a,b],6:[0,-b,a,0,0,b],7:[0,b,a,0,0,0],8:[0,b,-a,0,a,0]})[m.orientation]||[a,0,0,b,0,0];
}
function verifyXref(pdf,hasICC){
 const t=new TextDecoder('latin1').decode(pdf),m=t.match(/startxref\n(\d+)\n%%EOF\n$/);if(!m)fail('нет startxref');
 const offset=Number(m[1]),count=hasICC?7:6;
 const lines=t.slice(offset).split('\n');if(lines[0]!=='xref'||lines[1]!=='0 '+count||lines[2]!=='0000000000 65535 f ')fail('таблица xref');
 for(let i=1;i<count;i++){const a=lines[i+2]?.match(/^(\d{10}) 00000 n $/);if(!a||!t.startsWith(i+' 0 obj\n',Number(a[1])))fail('смещение объекта PDF')}
}
export async function verifyJPEGPDF(bytes,m){
 verifyXref(bytes,!!m.icc);
 const {PDFDocument,PDFRawStream,PDFName,PDFRef,PDFArray}=await import('../../vendor/pdf-lib/pdf-lib.mjs');
 const n=k=>PDFName.of(k),doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true}),c=doc.context;
 if(doc.getPageCount()!==1||c.enumerateIndirectObjects().length!==(m.icc?6:5)||doc.catalog.has(n('Names'))||doc.catalog.has(n('OpenAction'))||doc.getPage(0).node.has(n('Annots')))fail('лишние объекты PDF');
 const page=doc.getPage(0);if(page.getWidth()!==m.pw/1000||page.getHeight()!==m.ph/1000||page.getRotation().angle!==0)fail('физический размер или поворот страницы');
 const img=c.lookup(PDFRef.of(4)),content=c.lookup(PDFRef.of(5));
 if(!(img instanceof PDFRawStream)||img.dict.get(n('Subtype'))?.toString()!=='/Image'||img.dict.get(n('Filter'))?.toString()!=='/DCTDecode'||img.dict.get(n('Width'))?.toString()!==String(m.width)||img.dict.get(n('Height'))?.toString()!==String(m.height)||img.dict.get(n('BitsPerComponent'))?.toString()!=='8'||!same(img.getContents(),m.jpeg))fail('изменён JPEG-поток');
 const color=img.dict.get(n('ColorSpace'));
 if(m.icc){const profile=c.lookup(PDFRef.of(6));if(!(color instanceof PDFArray)||color.get(0)?.toString()!=='/ICCBased'||color.get(1)?.toString()!=='6 0 R'||!(profile instanceof PDFRawStream)||profile.dict.get(n('N'))?.toString()!==String(m.components)||!same(profile.getContents(),m.icc))fail('изменён ICC')}
 else if(color?.toString()!==(m.components===1?'/DeviceGray':'/DeviceRGB'))fail('цветовое пространство');
 const commands=new TextDecoder().decode(content.getContents()),match=commands.match(/^q\n(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) cm\n\/Im0 Do\nQ\n$/);
 if(!match||!expectedMatrix(m).every((v,i)=>v===Number(match[i+1])))fail('матрица ориентации');
 return {pageWidth:page.getWidth(),pageHeight:page.getHeight()};
}
export async function pilotJPEGPDF(input,policy,options={},init,report=()=>{}){
 const m=checkJPEGPDF(input,policy,options);report('Blood: JPEG → PDF без пересжатия');
 const r=nativeJPEGPDF(await init('jpegpdf'),input,m);
 if(r.length>MAX_RESULTS||r.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 const pdfPage=await verifyJPEGPDF(r,m);
 return {bytes:r,mime:'application/pdf',width:m.w,height:m.h,metadata:{sourceDpi:round(m.sourceDpi),outputDpi:round(m.actual),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,pdfPage,sourceDepth:8,engine:'blood-jpeg-pdf',note:'Blood: JPEG встроен в PDF без пересжатия. Проверены исходный сжатый поток, ориентация, размер страницы и ICC. '+(m.sourceDpi?'Физический DPI сохранён.':'Исходный DPI не задан; размер страницы рассчитан из 96 DPI.')+' Личные EXIF и комментарии удалены.'}};
}
