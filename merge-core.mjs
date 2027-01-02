import {PDFDocument,PDFName,PDFDict,PDFArray,PDFRawStream,PDFRef,PDFObjectCopier} from './vendor/pdf-lib/pdf-lib.mjs';
import {detectBytes,imageInfo,planSize,MiB,limits} from './formats.js';
const name=s=>PDFName.of(s);
import {MERGE_TYPES,MAX_MERGE_FILES,MAX_MERGE_FILE,mergeLimits} from './merge-limits.mjs?v=013';
export function validateMergeFiles(files,policy){
 if(!Array.isArray(files)||files.length<2||files.length>MAX_MERGE_FILES)throw Error('Выберите от 2 до 20 файлов');
 if(files.some(f=>!Number.isSafeInteger(f.size)||f.size<=0||f.size>MAX_MERGE_FILE))throw Error('Размер каждого файла: от 1 байта до 30 МиБ');
 if(files.reduce((sum,f)=>sum+f.size,0)>mergeLimits(policy).input)throw Error('Превышен общий предел размера файлов');
}
export function mergeImageInfo(bytes,type,policy){
 const info=imageInfo(bytes,type);planSize(info,{},policy);
 if(type==='TIFF'&&info.pages!==1)throw Error('Многостраничный TIFF сначала преобразуйте в отдельные страницы');
 if(type==='PNG'){
  let p=8;const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  while(p+12<=bytes.length){const n=view.getUint32(p),end=p+12+n;if(end>bytes.length)throw Error('Повреждён PNG');
   const kind=String.fromCharCode(...bytes.subarray(p+4,p+8));if(kind==='acTL')throw Error('Анимированный PNG не поддерживается');if(kind==='IEND')break;p=end}
 }
 return info;
}
export function assertStaticPDF(pdf){
 const c=pdf.catalog,ctx=pdf.context;
 if(c.has(name('OCProperties')))throw Error('PDF со слоями: объединение без изменения видимости пока не поддерживается');
 const form=ctx.lookup(c.get(name('AcroForm')));if(form instanceof PDFDict){const fields=ctx.lookup(form.get(name('Fields')));if(form.has(name('XFA'))||!(fields instanceof PDFArray)||fields.size())throw Error('PDF с формами или подписями пока не поддерживается')}
 if(c.has(name('OpenAction'))){const action=ctx.lookup(c.get(name('OpenAction')));if(action instanceof PDFDict)throw Error('PDF с автоматическими действиями не поддерживается')}
 const entries=ctx.enumerateIndirectObjects();if(entries.length>100000)throw Error('Слишком много объектов PDF');
 const seen=new Set(),dangerous=new Set(['/JavaScript','/Launch','/SubmitForm','/ImportData','/RichMedia','/Rendition','/GoToE','/GoToR','/Movie','/Sound','/EmbeddedFile','/FileAttachment','/3D','/Widget','/Sig']);
 function scan(o,depth=0){
  if(!o||o instanceof PDFRef||seen.has(o))return;
  if(depth>40||seen.size>400000)throw Error('Слишком сложная структура PDF');
  seen.add(o);
  if(o instanceof PDFRawStream){scan(o.dict,depth+1);return}
  if(o instanceof PDFArray){for(let i=0;i<o.size();i++)scan(o.get(i),depth+1);return}
  if(!(o instanceof PDFDict))return;
  for(const key of ['S','Type','Subtype','FT'])if(dangerous.has(ctx.lookup(o.get(name(key)))?.toString()))throw Error('PDF содержит интерактивные элементы, вложения или подписи');
  for(const key of ['AA','JS','XFA','EmbeddedFiles','RichMediaContent','DestOutputProfileRef'])if(o.has(name(key)))throw Error('PDF содержит активные или внешние данные');
  if(ctx.lookup(o.get(name('S')))?.toString()==='/URI'){
   const uri=ctx.lookup(o.get(name('URI')))?.decodeText?.()??'';
   if(!/^https?:\/\/|^mailto:/i.test(uri))throw Error('PDF содержит неподдерживаемую ссылку');
  }
  for(const [,v] of o.entries())scan(v,depth+1);
 }
 for(const [,o] of entries)scan(o);
}
// Document-level output intent must be identical across all inputs. It cannot
// silently be dropped or applied to untagged documents.
async function intentSignature(pdf){
 const n=pdf.catalog.get(name('OutputIntents'));if(!n)return null;
 const ctx=pdf.context,seen=new Set();let visits=0;
 async function canon(o,depth=0){
  if(depth>20||++visits>4000)throw Error('Слишком сложный цветовой профиль PDF');
  o=ctx.lookup(o);if(!o)throw Error('Не удалось прочитать цветовой профиль PDF');
  if(seen.has(o))throw Error('Циклический цветовой профиль PDF');
  if(o instanceof PDFArray||o instanceof PDFDict||o instanceof PDFRawStream){seen.add(o);let val;
   if(o instanceof PDFArray){val=[];for(let i=0;i<o.size();i++)val.push(await canon(o.get(i),depth+1))}
   else if(o instanceof PDFRawStream){const bytes=o.getContents();if(bytes.length>8*MiB)throw Error('ICC PDF превышает предел');val=['stream',await canon(o.dict,depth+1),Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('')]}
   else{val=[];for(const [k,v] of o.entries().sort((a,b)=>a[0].toString().localeCompare(b[0].toString())))val.push([k.toString(),await canon(v,depth+1)])}
   seen.delete(o);return val;
  }
  return o.toString();
 }
 return JSON.stringify(await canon(n));
}
function pageShape(page){return [page.getMediaBox(),page.getCropBox(),page.getBleedBox(),page.getTrimBox(),page.getArtBox(),page.getRotation().angle,page.doc.context.lookup(page.node.get(name('UserUnit')))?.toString()??'1']}
function imageStreamsAreLossless(pdf){
 let count=0;for(const [,o] of pdf.context.enumerateIndirectObjects())if(o instanceof PDFRawStream&&o.dict.get(name('Subtype'))?.toString()==='/Image'){
  count++;const filter=o.dict.get(name('Filter'))?.toString()??'';if(/DCTDecode|JPXDecode|JBIG2Decode/.test(filter))return false;
 }
 return count>0;
}
async function nativePDFMerge(files,policy,codecLoader,onProgress){
 const MiB2=1024**2,limit=mergeLimits(policy),sum=files.reduce((n,f)=>n+f.size,0);
 if(!codecLoader||sum>(policy.mobile?6:12)*MiB2-4-4*files.length||files.some(f=>f.size>8*MiB2))return null;
 // Only PDF-only batches use the native pilot. Mixed image/PDF conversion
 // continues through the proven image and PDF-lib path.
 for(const file of files){if(typeof file.slice!=='function'||detectBytes(new Uint8Array(await file.slice(0,16384).arrayBuffer()),'')!=='PDF')return null}
 const {allowNativePDF,verifyMergedPDF}=await import('./blood-lab/pdfmerge/verify.mjs?v=0225');
 const inputs=[],sources=[],parts=[];let total=0;
 for(let i=0;i<files.length;i++){
  const file=files[i];onProgress({index:i,total:files.length,name:file.name});
  const input=new Uint8Array(await file.arrayBuffer());if(input.length!==file.size||detectBytes(input,'')!=='PDF')return null;
  const pdf=await PDFDocument.load(input,{updateMetadata:false,throwOnInvalidObject:true,ignoreEncryption:false});assertStaticPDF(pdf);
  if(!allowNativePDF(pdf))return null;
  const count=pdf.getPageCount();if(count<1||total+count>limit.pages)return null;
  total+=count;inputs.push(input);sources.push(pdf);parts.push({name:file.name,type:'PDF',pages:count,metadata:null});
 }
 const codec=typeof codecLoader==='function'?await codecLoader():codecLoader;if(!codec)return null;
 onProgress({index:files.length,total:files.length,name:'Blood: проверка страниц…'});
 const bytes=codec.merge(inputs);if(bytes.length>limit.output)return null;
 const output=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true,ignoreEncryption:false});assertStaticPDF(output);
 const verified=verifyMergedPDF(sources,output);if(verified.pages!==total)return null;
 return {bytes,pages:total,parts,engine:'blood-pdf-merge',verifiedStreamBytes:verified.verifiedStreamBytes};
}
export async function mergePDF(files,{policy=limits(),convertImage,onProgress=()=>{},nativeCodec=null}={}){
 validateMergeFiles(files,policy);
 if(nativeCodec)try{const result=await nativePDFMerge(files,policy,nativeCodec,onProgress);if(result)return result}catch{}
 const limit=mergeLimits(policy),out=await PDFDocument.create({updateMetadata:false});let total=0,intent,partsBytes=0;const parts=[];
 for(let i=0;i<files.length;i++){
  const file=files[i];onProgress({index:i,total:files.length,name:file.name});
  try{
   let input=new Uint8Array(await file.arrayBuffer());if(input.length!==file.size)throw Error('Файл прочитан не полностью');
   const type=detectBytes(input,'');if(!MERGE_TYPES.has(type))throw Error('Поддерживаются PDF, JPEG, PNG, TIFF, HEIC, AVIF и BMP');
   let details=null;
   if(type!=='PDF'){
    mergeImageInfo(input,type,policy);if(!convertImage)throw Error('Нет декодера изображений');
    const r=await convertImage(input,type,limit.output-partsBytes);input=r.bytes;details=r.metadata;
   }
   partsBytes+=input.byteLength;if(partsBytes>limit.output)throw Error('Превышен суммарный предел промежуточного PDF');
   const pdf=await PDFDocument.load(input,{updateMetadata:false,throwOnInvalidObject:true,ignoreEncryption:false});assertStaticPDF(pdf);
   if(type!=='PDF'&&(!imageStreamsAreLossless(pdf)||pdf.getPageCount()!==1))throw Error('Не удалось проверить сжатие изображения без потерь');
   const sig=await intentSignature(pdf);
   if(i===0){intent=sig;if(sig!==null){const value=pdf.catalog.get(name('OutputIntents'));out.catalog.set(name('OutputIntents'),PDFObjectCopier.for(pdf.context,out.context).copy(value))}}
   else if(sig!==intent)throw Error('Различные общие ICC-профили PDF (OutputIntent). Объединение без изменения цвета невозможно');
   const count=pdf.getPageCount();if(count<1||total+count>limit.pages)throw Error('Допустимо не более 200 страниц в результате');
   const pages=await out.copyPages(pdf,pdf.getPageIndices());
   for(let j=0;j<pages.length;j++){
    const expected=pageShape(pdf.getPage(j)),actual=pageShape(pages[j]);
    if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('Размер или ориентация страницы изменились');
    out.addPage(pages[j]);
   }
   total+=count;parts.push({name:file.name,type,pages:count,metadata:details});
  }catch(e){throw Error(file.name+': '+e.message)}
 }
 onProgress({index:files.length,total:files.length,name:'Сохранение PDF…'});
 const bytes=await out.save({useObjectStreams:true,addDefaultPage:false,updateFieldAppearances:false});
 if(bytes.length>limit.output||out.getPageCount()!==total)throw Error('Превышен предел результата или число страниц не совпало');
 return {bytes,pages:total,parts};
}
