import {checkTIFF8Input} from '../tiff8/core.mjs?v=0195';
import {checkPNG8Input} from '../png8/core.mjs?v=0185';
import {verifyRasterRGBA} from '../rasterjpeg/core.mjs?v=0190';
import {decodeRows} from '../../png-depth.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood raster PDF: '+s)};
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
const quality=o=>o.quality==null||Math.abs(Number(o.quality)-.9)<1e-8||Number(o.quality)===1;
export const PNG_PDF_HASH='68c8998d3eb89319e5c6db258c167740dfe20d9c8c51bd47c2588e6eb8ab66ab';
export async function makeBloodPNGPDF(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==PNG_PDF_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligiblePNGPDF(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='PNG'&&target==='PDF'&&file.size>0&&file.size<=8*MiB&&quality(options)&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function eligibleRasterPDF(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['BMP','TIFF'].includes(type)&&target==='PDF'&&file.size>0&&file.size<=24*MiB&&quality(options)&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkRasterPDF(input,type,policy,options={}){
 if(!quality(options)||options.resize||options.pdfIcc||options.dpiOverride)fail('режим');
 const m=checkPNG8Input(input,type,policy,options),w=m.width,h=m.height,alpha=m.ch===2||m.ch===4,colors=m.ch<=2?1:3;
 const {dpi,pw,ph,actual}=geometry(w,h,m.dpi);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if((alpha?40:32)*w*h+input.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {...m,w,h,idat:null,alpha,colors,pw,ph,sourceDpi:m.dpi,dpi,actual};
}
function geometry(w,h,sourceDpi){
 const dpi=sourceDpi||{x:96,y:96},pw=Math.round(w*72/dpi.x*1000),ph=Math.round(h*72/dpi.y*1000);
 if(!Number.isSafeInteger(pw)||!Number.isSafeInteger(ph)||pw<100||ph<100||pw>14_400_000||ph>14_400_000)fail('физический размер PDF');
 const actual={x:w*72000/pw,y:h*72000/ph};
 if(Math.abs(actual.x-dpi.x)>.06||Math.abs(actual.y-dpi.y)>.06)fail('точность размера PDF');
 return {dpi,pw,ph,actual};
}
export function checkPNGPDF(input,policy,options={}){
 if(!quality(options)||options.resize||options.pdfIcc||options.dpiOverride)fail('режим');
 const m=checkTIFF8Input(input,policy,options);if(m.p.list.some(x=>x.type==='eXIf'))fail('непроверенная ориентация EXIF');
 const {width:w,height:h}=m.p,alpha=m.ch===2||m.ch===4,colors=m.ch<=2?1:3;
 const {dpi,pw,ph,actual}=geometry(w,h,m.dpi);
 const parts=m.p.list.filter(c=>c.type==='IDAT').map(c=>c.data),idat=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let at=0;for(const p of parts){idat.set(p,at);at+=p.length}
 planSize(m.p,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if((alpha?36:20)*w*h+input.length+idat.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {...m,w,h,idat,alpha,colors,pw,ph,sourceDpi:m.dpi,dpi,actual};
}
export function nativePNGPDF(e,input,m){
 const cap=(m.alpha||!m.idat?Math.ceil(m.w*m.h*m.ch*1.04)+2*m.h+MiB:m.idat.length)+ (m.icc?.length||0)+4096;
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let ic=0,z=0,q=0;const len=m.icc?.length||0,n=m.alpha||!m.idat?0:m.idat.length;
 try{
  if(len)ic=e.blood_alloc(len,16)>>>0;if(n)z=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(len&&!ic||n&&!z||!q||Math.max(p+input.length,ic+len,z+n,q+cap)>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  if(len)new Uint8Array(e.memory.buffer,ic,len).set(m.icc);
  if(n)new Uint8Array(e.memory.buffer,z,n).set(m.idat);
  const bytes=m.idat?e.png_to_pdf(p,input.length,z,n,ic,len,m.w,m.h,m.ch,m.pw,m.ph,q,cap):e.raster_to_pdf(p,input.length,ic,len,m.w,m.h,m.ch,m.type==='BMP'?1:2,m.pw,m.ph,q,cap);if(bytes<=0||bytes>cap)fail('кодирование '+bytes);
  return new Uint8Array(e.memory.buffer,q,bytes).slice();
 }finally{if(q)e.blood_free(q,cap);if(z)e.blood_free(z,n);if(ic)e.blood_free(ic,len);e.blood_free(p,input.length)}
}
function verifyXref(pdf,count){
 const t=new TextDecoder('latin1').decode(pdf),m=t.match(/startxref\n(\d+)\n%%EOF\n$/);if(!m)fail('нет startxref');
 const lines=t.slice(Number(m[1])).split('\n');if(lines[0]!=='xref'||lines[1]!=='0 '+count||lines[2]!=='0000000000 65535 f ')fail('таблица xref');
 for(let i=1;i<count;i++){const a=lines[i+2]?.match(/^(\d{10}) 00000 n $/);if(!a||!t.startsWith(i+' 0 obj\n',Number(a[1])))fail('смещение объекта PDF')}
}
export async function verifyPNGPDF(bytes,m){
 const count=6+Number(!!m.icc)+Number(m.alpha);verifyXref(bytes,count);
 const {PDFDocument,PDFRawStream,PDFName,PDFRef,PDFArray,PDFDict}=await import('../../vendor/pdf-lib/pdf-lib.mjs');
 const n=k=>PDFName.of(k),doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true}),ctx=doc.context;
 if(doc.getPageCount()!==1||ctx.enumerateIndirectObjects().length!==count-1||doc.catalog.has(n('Names'))||doc.catalog.has(n('OpenAction'))||doc.getPage(0).node.has(n('Annots')))fail('лишние объекты PDF');
 const page=doc.getPage(0);if(page.getWidth()!==m.pw/1000||page.getHeight()!==m.ph/1000||page.getRotation().angle!==0)fail('физический размер страницы');
 const img=ctx.lookup(PDFRef.of(4)),content=ctx.lookup(PDFRef.of(5));
 const check=(o,colors)=>{
  if(!(o instanceof PDFRawStream)||o.dict.get(n('Subtype'))?.toString()!=='/Image'||o.dict.get(n('Filter'))?.toString()!=='/FlateDecode'||o.dict.get(n('Width'))?.toString()!==String(m.w)||o.dict.get(n('Height'))?.toString()!==String(m.h)||o.dict.get(n('BitsPerComponent'))?.toString()!=='8')fail('структура изображения PDF');
  const p=o.dict.get(n('DecodeParms'));if(!(p instanceof PDFDict)||p.get(n('Predictor'))?.toString()!=='15'||p.get(n('Colors'))?.toString()!==String(colors)||p.get(n('BitsPerComponent'))?.toString()!=='8'||p.get(n('Columns'))?.toString()!==String(m.w))fail('PNG predictor');
 };
 check(img,m.colors);
 const color=img.dict.get(n('ColorSpace'));
 if(m.icc){const profile=ctx.lookup(PDFRef.of(6));if(!(color instanceof PDFArray)||color.get(0)?.toString()!=='/ICCBased'||color.get(1)?.toString()!=='6 0 R'||!(profile instanceof PDFRawStream)||profile.dict.get(n('N'))?.toString()!==String(m.colors)||!same(profile.getContents(),m.icc))fail('изменён ICC')}
 else if(color?.toString()!==(m.colors===1?'/DeviceGray':'/DeviceRGB'))fail('цветовое пространство');
 let mask=null;
 if(m.alpha){const id=m.icc?7:6;if(img.dict.get(n('SMask'))?.toString()!==id+' 0 R')fail('alpha SMask');
  mask=ctx.lookup(PDFRef.of(id));check(mask,1);if(mask.dict.get(n('ColorSpace'))?.toString()!=='/DeviceGray')fail('цвет SMask');
 }else if(img.dict.has(n('SMask')))fail('лишняя маска');
 const commands=new TextDecoder().decode(content.getContents()),match=commands.match(/^q\n([\d.]+) 0.000 0.000 ([\d.]+) 0.000 0.000 cm\n\/Im0 Do\nQ\n$/);
 if(!match||Number(match[1])!==m.pw/1000||Number(match[2])!==m.ph/1000)fail('матрица страницы');
 // Independent, bounded PNG unfilter/decompression for original and PDF.
 if(!m.idat){
  // Reconstruct from the actual PDF streams and compare directly to BMP
  // palette/BGR or independently inflated TIFF strips, not native decoder output.
  const c=decodeRows({width:m.w,height:m.h,depth:8,color:m.colors===1?0:2,interlace:0,list:[{type:'IDAT',data:img.getContents()}]});
  const a=mask?decodeRows({width:m.w,height:m.h,depth:8,color:0,interlace:0,list:[{type:'IDAT',data:mask.getContents()}]}):null;
  const rgba=new Uint8Array(m.w*m.h*4);
  for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){
   const j=(y*m.w+x)*4,i=y*c.stride+1+x*m.colors;
   rgba[j]=c.raw[i];rgba[j+1]=c.raw[i+(m.colors===1?0:1)];rgba[j+2]=c.raw[i+(m.colors===1?0:2)];rgba[j+3]=a?a.raw[y*a.stride+1+x]:255;
  }
  verifyRasterRGBA(m,rgba);
 }else{
 const original=decodeRows(m.p);
 if(!m.alpha){
  if(!same(img.getContents(),m.idat))fail('изменён исходный IDAT');
 }else{
  const c=decodeRows({width:m.w,height:m.h,depth:8,color:m.colors===1?0:2,interlace:0,list:[{type:'IDAT',data:img.getContents()}]});
  const a=decodeRows({width:m.w,height:m.h,depth:8,color:0,interlace:0,list:[{type:'IDAT',data:mask.getContents()}]});
  for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){
   const j=y*original.stride+1+x*m.ch,i=y*c.stride+1+x*m.colors;
   for(let k=0;k<m.colors;k++)if(c.raw[i+k]!==original.raw[j+k])fail('изменён цветовой сэмпл PNG');
   if(a.raw[y*a.stride+1+x]!==original.raw[j+m.ch-1])fail('изменён alpha-сэмпл PNG');
  }
 }
 }
 return {pageWidth:page.getWidth(),pageHeight:page.getHeight(),samples:m.w*m.h*m.ch};
}
export async function pilotPNGPDF(input,policy,options={},init,report=()=>{}){
 const m=checkPNGPDF(input,policy,options);report('Blood: PNG → PDF без потерь');
 const r=nativePNGPDF(await init('pngpdf'),input,m);
 if(r.length>MAX_RESULTS||r.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 const v=await verifyPNGPDF(r,m);
 return {bytes:r,mime:'application/pdf',width:m.w,height:m.h,metadata:{sourceDpi:round(m.sourceDpi),outputDpi:round(m.actual),iccPresent:!!m.icc,iccPreserved:m.icc&&!m.assigned?true:null,profileBytes:m.icc?.length||0,pdfPage:{pageWidth:v.pageWidth,pageHeight:v.pageHeight},sourceDepth:8,engine:'blood-png-pdf',note:'Blood: PNG встроен в PDF без потери цветовых значений. '+(m.alpha?'Прозрачность сохранена отдельной маской SMask.':'Исходный IDAT сохранён без пересжатия.')+' Проверены '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, размер и ICC. '+(m.sourceDpi?'Физический DPI сохранён.':'Исходный DPI не задан; размер страницы рассчитан из 96 DPI.')+(m.assigned?' Встроен стандартный sRGB согласно исходной декларации.':'')}};
}

export async function pilotRasterPDF(input,type,policy,options={},init,report=()=>{}){
 const m=checkRasterPDF(input,type,policy,options);report('Blood: '+type+' → PDF без потерь');
 const r=nativePNGPDF(await init('pngpdf'),input,m);
 if(r.length>MAX_RESULTS||r.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 const v=await verifyPNGPDF(r,m);
 return {bytes:r,mime:'application/pdf',width:m.w,height:m.h,metadata:{sourceDpi:round(m.sourceDpi),outputDpi:round(m.actual),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,pdfPage:{pageWidth:v.pageWidth,pageHeight:v.pageHeight},sourceDepth:8,engine:'blood-raster-pdf',note:'Blood: '+type+' → PDF без потери цветовых значений и промежуточного PNG. '+(m.alpha?'Прозрачность сохранена отдельной маской SMask. ':'')+'Проверены '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, размер и ICC. '+(m.sourceDpi?'Физический DPI сохранён.':'Исходный DPI не задан; размер страницы рассчитан из 96 DPI.')}};
}
