import {tryBloodFile,canTryBlood} from './blood-jpeg-client.mjs?v=0225';
export {createBloodBatch} from './blood-jpeg-client.mjs?v=0225';
import {checkConverterSize} from './converter-limits.mjs?v=017';
import {startPDFTextPilot} from './pdf-text-pilot.mjs?v=0225';
import {localPDFTask} from './pdf-local-range.mjs?v=017';
import {inspectFile,imageInfo,planSize,limits,MAX_RESULTS,MiB} from './formats.js?v=007';
import {PackedCMapReaderFactory,PackedStandardFontDataFactory} from './pdf-resources.js';
const $=id=>document.getElementById(id);
export const EXT={JPEG:'jpg',PNG:'png',WebP:'webp',TIFF:'tiff',ICO:'ico',AVIF:'avif',PDF:'pdf'};
export const TARGETS=Object.fromEntries(['JPEG','PNG','WebP','GIF','BMP','AVIF','HEIC','TIFF','ICO','SVG'].map(k=>[k,['PNG','JPEG','TIFF','PDF','WebP','AVIF','ICO'].filter(t=>t!==k)]));
TARGETS.PDF=['JPEG','PNG','TIFF','TXT'];
TARGETS.SVG=['PNG','JPEG','TIFF','PDF'];
for(const type of ['CSV','TSV','JSON','XLSX'])TARGETS[type]=['XLSX','CSV','TSV','JSON'].filter(t=>t!==type);
TARGETS.ZIP=['Извлечь'];
for(const type of ['DOCX','TXT','HTML'])TARGETS[type]=['DOCX','TXT','HTML'].filter(t=>t!==type);
const AUDIO_TARGETS=['MP3','WAV','OGG'];
for(const type of [...AUDIO_TARGETS,'M4A'])TARGETS[type]=AUDIO_TARGETS.filter(t=>t!==type);
for(const type of ['MP4','WebM'])TARGETS[type]=['MP4','WebM','GIF',...AUDIO_TARGETS].filter(t=>t!==type);
TARGETS.GIF.push('MP4','WebM');
const MEDIA_TYPES=new Set(['MP3','WAV','OGG','MP4','WebM','M4A']);
const DATA_TYPES=new Set(['CSV','TSV','JSON','XLSX','ZIP','DOCX','TXT','HTML']);
export function abortCheck(signal){if(signal?.aborted)throw new DOMException('Преобразование отменено','AbortError')}
function canvas(w,h,policy=limits()){
 if(!w||!h||w*h>policy.maxPixels||w>policy.maxSide||h>policy.maxSide)throw Error('Страница или изображение превышают безопасный предел');
 const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
async function encode(c,mime='image/png',q=.9){let b=await new Promise(r=>c.toBlob(r,mime,q));if(!b||b.type!==mime)throw Error('Браузер не смог кодировать изображение');return b}
function dataWorker(payload,transfers,signal){
 abortCheck(signal);return new Promise((ok,fail)=>{
 const w=new Worker(new URL('./data-worker.js?v=0225',import.meta.url),{type:'module'});let done=false;
 const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);w.terminate();error?fail(error):ok(result)};
 const cancel=()=>finish(new DOMException('Отменено','AbortError'));
 const timer=setTimeout(()=>finish(Error('Лимит времени обработки таблицы или архива.')),45000);
 signal?.addEventListener('abort',cancel,{once:true});w.onmessage=e=>e.data?.error?finish(Error(e.data.error)):finish(null,e.data.results);
 w.onerror=e=>finish(Error('Ошибка локального обработчика: '+(e.message||'не удалось запустить')));
 w.postMessage(payload,transfers);
 });
}
function pdfTextWorker(input,signal){
 abortCheck(signal);return new Promise((ok,fail)=>{
 const w=new Worker(new URL('./pdf-text-worker.mjs?v=0225',import.meta.url),{type:'module'});let done=false;
 const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);w.terminate();error?fail(error):ok(result)};
 const cancel=()=>finish(new DOMException('Отменено','AbortError'));
 const timer=setTimeout(()=>finish(Error('Лимит нативного чтения PDF')),4000);
 signal?.addEventListener('abort',cancel,{once:true});w.onmessage=e=>e.data?.error?finish(Error(e.data.error)):finish(null,e.data.results);
 w.onerror=e=>finish(Error('Ошибка нативного чтения PDF: '+(e.message||'не удалось запустить')));
 w.postMessage({input},[input]);
 });
}
function mediaWorker(payload,transfers,signal,onProgress){
 abortCheck(signal);return new Promise((ok,fail)=>{
 const w=new Worker(new URL('./media-worker.js?v=007',import.meta.url),{type:'module'});let done=false;
 const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);w.terminate();error?fail(error):ok(result)};
 const cancel=()=>finish(new DOMException('Отменено','AbortError'));
 const timer=setTimeout(()=>finish(Error('Медиа: превышен лимит времени обработки. Попробуйте меньший файл.')),120000);
 signal?.addEventListener('abort',cancel,{once:true});w.onmessage=e=>{if(e.data?.progress){onProgress(e.data.progress);return}e.data?.error?finish(Error(e.data.error)):finish(null,e.data.results)};
 w.onerror=e=>finish(Error('Ошибка локального кодека: '+(e.message||'не удалось запустить')));
 w.postMessage(payload,transfers);
 });
}
function dataResult(r){return {blob:new Blob([r.bytes],{type:r.mime}),name:r.name,metadata:r.metadata}}
export async function makeArchive(files,remaining=MAX_RESULTS,signal){
 abortCheck(signal);if(!files.length||files.length>10||files.some(f=>f.size>30*MiB)||files.reduce((s,f)=>s+f.size,0)>60*MiB)throw Error('ZIP: до 10 файлов, 30 МБ на файл, суммарно до 60 МБ');
 const input=[];for(const f of files){abortCheck(signal);input.push({name:f.name,input:await f.arrayBuffer()})}
 const results=await dataWorker({pack:true,files:input,remaining},input.map(f=>f.input),signal);return results.map(dataResult);
}
function waitWorker(input,type,target,options,policy,signal,onProgress=()=>{}){
 abortCheck(signal);return new Promise((ok,fail)=>{
  const w=new Worker(new URL('./magick-worker.js?v=0184',import.meta.url),{type:'module'});
  let done=false;const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);w.terminate();error?fail(error):ok(result)};
  const cancel=()=>finish(new DOMException('Отменено','AbortError'));
  const timer=setTimeout(()=>finish(Error('Лимит времени обработки; попробуйте меньшее изображение.')),60000);
  signal?.addEventListener('abort',cancel,{once:true});w.onmessage=e=>e.data?.progress?onProgress(e.data.progress):e.data?.error?finish(Error(e.data.error)):finish(null,e.data);
  w.onerror=e=>finish(Error('Ошибка локального WASM-декодера: '+(e.message||'не удалось запустить')));
  if(input instanceof Blob)w.postMessage({file:input,type,target,options,policy});else w.postMessage({input,type,target,options,policy},[input]);
 })
}
const safeTags=new Set(['svg','g','defs','path','rect','circle','ellipse','line','polyline','polygon','text','tspan','linearGradient','radialGradient','stop','clipPath','mask','pattern','title','desc','use']);
export function sanitizeSvg(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('SVG с DTD и внешними сущностями отклонён');
 const doc=new DOMParser().parseFromString(text,'image/svg+xml'),root=doc.documentElement;
 if(root.localName!=='svg'||doc.querySelector('parsererror'))throw Error('Некорректный SVG');
 const els=[...root.querySelectorAll('*')];if(els.length>15000)throw Error('Слишком сложный SVG');
 for(const el of [root,...els]){
  if(el!==root&&!safeTags.has(el.localName)){el.remove();continue;}
  for(const a of [...el.attributes]){
   const k=a.localName.toLowerCase(),v=a.value.trim();
   if(k.startsWith('on')||['style','src','srcset','action','systemlanguage','base'].includes(k)&&(/url\s*\(|@import|javascript:|https?:|\/\//i.test(v)||k!=='style')) {el.removeAttributeNode(a);continue}
   if(k==='href'&&!/^#[A-Za-z0-9._:-]+$/.test(v)){el.removeAttributeNode(a);continue}
   if(/url\s*\(/i.test(v)&&!/^(?:\s*url\(\s*#[A-Za-z0-9._:-]+\s*\)\s*)$/i.test(v)){el.removeAttributeNode(a);continue}
   if(/javascript:|data:|https?:\/\//i.test(v)&&!k.startsWith('xmlns'))el.removeAttributeNode(a);
  }
 }
 const unit=v=>{if(!v)return null;const m=v.match(/^([\d.]+)(px|pt|mm|cm|in)?$/);if(!m)return null;return +m[1]*({px:1,pt:96/72,mm:96/25.4,cm:96/2.54,in:96}[m[2]||'px'])};
 let box=root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);let w=unit(root.getAttribute('width')),h=unit(root.getAttribute('height'));
 if((!w||!h)&&box?.length===4&&box[2]>0&&box[3]>0){w=w||box[2];h=h||box[3];}
 if(!w||!h)throw Error('SVG должен иметь width/height или viewBox');
 w=Math.ceil(w);h=Math.ceil(h);planSize({width:w,height:h});
 root.setAttribute('width',String(w));root.setAttribute('height',String(h));
 if(!root.hasAttribute('xmlns'))root.setAttribute('xmlns','http://www.w3.org/2000/svg');
 return {text:new XMLSerializer().serializeToString(root),width:w,height:h};
}
async function svgRaster(file,options,policy,signal){
 if(file.size>5*MiB)throw Error('SVG больше 5 МБ');const svg=sanitizeSvg(await file.text());abortCheck(signal);const plan=planSize(svg,options,policy);
 const blob=new Blob([svg.text],{type:'image/svg+xml'}),u=URL.createObjectURL(blob);let im,c;
 try{im=new Image();im.src=u;await im.decode();c=canvas(plan.width,plan.height,policy);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return await encode(c)}finally{URL.revokeObjectURL(u);if(c)c.width=c.height=0;if(im)im.src=''}
}
function inspectPDF(file,allowConvert,signal){
 abortCheck(signal);return new Promise((ok,fail)=>{
 const w=new Worker(new URL('./pdf-color-worker.js?v=017',import.meta.url),{type:'module'});let done=false;
 const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);w.terminate();error?fail(error):ok(result)};
 const cancel=()=>finish(new DOMException('Отменено','AbortError'));
 const timer=setTimeout(()=>finish(Error('Анализ ICC-профиля PDF превышает лимит времени.')),30000);
 signal?.addEventListener('abort',cancel,{once:true});w.onmessage=e=>e.data?.error?finish(Error(e.data.error)):finish(null,e.data);
 w.onerror=e=>finish(Error('Ошибка анализа ICC PDF: '+(e.message||'не удалось запустить')));
 w.postMessage({file,allowConvert});
 })
}
let pdfjs;
async function pdfModule(){
 if(!pdfjs){pdfjs=await import('./vendor/pdfjs/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;}
 return pdfjs;
}
function baseName(name){return (name.replace(/\.[^.]+$/,'')||'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,180)}
function resultFile(r,name){return {blob:new Blob([r.bytes],{type:r.mime}),name,width:r.width,height:r.height,metadata:r.metadata}}
export async function convertFile(file,type,target,options={},onResult=()=>{},onProgress=()=>{},signal,bloodBatch=null){
 abortCheck(signal);const policy=limits(),base=baseName(file.name),o={...options};if(!TARGETS[type]?.includes(target)&&type!==target)throw Error('Неподдерживаемая пара');checkConverterSize(file.size,type,policy);
 if(MEDIA_TYPES.has(type)||type==='GIF'&&MEDIA_TYPES.has(target)){
  if(file.size>30*MiB)throw Error('Файл больше 30 МБ');const input=await file.arrayBuffer();
  const results=await mediaWorker({input,type,target,name:file.name,remaining:o.remaining??MAX_RESULTS,mobile:policy.mobile},[input],signal,onProgress);for(const r of results){abortCheck(signal);onResult(dataResult(r))}return;
 }
 if(DATA_TYPES.has(type)){
  onProgress('Локальная обработка данных');if(file.size>30*MiB)throw Error('Файл больше 30 МБ');const input=await file.arrayBuffer();
  const results=await dataWorker({input,type,target,name:file.name,remaining:o.remaining??MAX_RESULTS},[input],signal);for(const r of results){abortCheck(signal);onResult(dataResult(r))}return;
 }
 if(type==='PDF'&&target==='TXT'){
  onProgress('Извлечение текстового слоя PDF');
  const pilot=startPDFTextPilot(file,pdfTextWorker,signal);
  const strictPages=await pilot.fast();abortCheck(signal);
  if(strictPages){
   if(!strictPages.some(x=>x.trim()))throw Error('В PDF нет текстового слоя. Для сканов требуется OCR, пока не поддерживается.');
   const blob=new Blob([strictPages.join('\n\f\n')],{type:'text/plain;charset=utf-8'});
   if(blob.size>(o.remaining??MAX_RESULTS))throw Error('Результат превышает предел');
   onResult({blob,name:base+'.txt',metadata:{kind:'document',engine:'blood-pdf-text-fast',note:'Blood: текст и порядок страниц проверены строгим независимым разбором PDF. Текстовый слой PDF; расположение, изображения и оформление не переносятся. Страницы без текста: '+strictPages.filter(x=>!x.trim()).length+'.'}});return;
  }
  let pdf;try{pdf=await pdfModule();abortCheck(signal)}catch(e){pilot.stop();throw e}
  let task;try{({task}=localPDFTask(pdf,file,{isEvalSupported:false,enableXfa:false,useWasm:false,disableAutoFetch:true,disableStream:true,disableRange:true,CMapReaderFactory:PackedCMapReaderFactory,StandardFontDataFactory:PackedStandardFontDataFactory,useWorkerFetch:false,cMapPacked:true}))}catch(e){pilot.stop();throw e}
  const cancel=()=>{task.destroy().catch(()=>{})};signal?.addEventListener('abort',cancel,{once:true});
  try{const doc=await task.promise;if(doc.numPages>30)throw Error('Максимум 30 страниц');let pages=[],length=0;
   for(let i=1;i<=doc.numPages;i++){abortCheck(signal);onProgress('Текст страницы '+i+'/'+doc.numPages);const page=await doc.getPage(i);try{const t=await page.getTextContent();const str=t.items.map(x=>typeof x.str==='string'?x.str+(x.hasEOL?'\n':' '):'').join('').trimEnd();length+=str.length;if(length>8*MiB)throw Error('Текст PDF превышает предел');pages.push(str)}finally{page.cleanup()}}
   if(!pages.some(x=>x.trim()))throw Error('В PDF нет текстового слоя. Для сканов требуется OCR, пока не поддерживается.');
   const checked=await pilot.choose(pages);abortCheck(signal);
   const blob=new Blob([checked.pages.join('\n\f\n')],{type:'text/plain;charset=utf-8'});if(blob.size>(o.remaining??MAX_RESULTS))throw Error('Результат превышает предел');onResult({blob,name:base+'.txt',metadata:{kind:'document',...(checked.native?{engine:'blood-pdf-text'}:{}),note:(checked.native?'Blood: текст и порядок всех страниц проверены PDF.js. ':'')+'Текстовый слой PDF; расположение, изображения и оформление не переносятся. Страницы без текста: '+pages.filter(x=>!x.trim()).length+'.'}})
  }finally{pilot.stop();signal?.removeEventListener('abort',cancel);await task.destroy().catch(()=>{})}return;
 }
 if(type==='PDF'){
  onProgress('Проверка цветовых профилей PDF');const color=await inspectPDF(file,!!o.allowPdfColorConvert,signal);
  const pdf=await pdfModule();abortCheck(signal);
  const {task}=localPDFTask(pdf,file,{isEvalSupported:false,enableXfa:false,useWasm:false,disableAutoFetch:true,disableStream:true,disableRange:true,maxImageSize:policy.maxPixels,CMapReaderFactory:PackedCMapReaderFactory,StandardFontDataFactory:PackedStandardFontDataFactory,useWorkerFetch:false,cMapPacked:true});
  const cancel=()=>{task.destroy().catch(()=>{})};signal?.addEventListener('abort',cancel,{once:true});
  try{const doc=await task.promise;if(doc.numPages>30)throw Error('Максимум 30 страниц');let bytes=0;
   for(let i=1;i<=doc.numPages;i++){abortCheck(signal);onProgress(`Страница ${i}/${doc.numPages}`);const p=await doc.getPage(i),dpi=Number(o.dpi)||150,v=p.getViewport({scale:dpi/72}),c=canvas(Math.ceil(v.width),Math.ceil(v.height),policy);
    try{const ctx=c.getContext('2d',{alpha:false,colorSpace:'srgb'});if(!ctx||ctx.getContextAttributes?.().colorSpace&&ctx.getContextAttributes().colorSpace!=='srgb')throw Error('Не удалось создать sRGB Canvas');
     const render=p.render({canvasContext:ctx,viewport:v,background:'#fff'}),abort=()=>render.cancel();signal?.addEventListener('abort',abort,{once:true});try{await render.promise}finally{signal?.removeEventListener('abort',abort)}abortCheck(signal);
     const png=await encode(c),r=await waitWorker(await png.arrayBuffer(),'PNG',target,{...o,resize:0,dpiOverride:dpi,pdfIcc:color.icc,remaining:(o.remaining||MAX_RESULTS)-bytes},policy,signal);bytes+=r.bytes.length;
     r.metadata.pdfRaster=true;r.metadata.pdfColorMode=color.mode;r.metadata.pdfSourceMatched=color.sourceMatched;r.metadata.note=color.mode==='preserved'?'Растр sRGB; исходный встроенный sRGB ICC сохранён побайтно.'+(color.mixed?' Другие цветовые пространства (например, печатные метки) композитно растеризованы в sRGB.':''):color.mode==='assigned'?'У PDF нет встроенного ICC: растру назначен стандартный sRGB-профиль.':'Явное преобразование PDF в sRGB; исходные профили не сохранены.';onResult(resultFile(r,`${base}-${String(i).padStart(3,'0')}.${EXT[target]}`));
    }finally{c.width=c.height=0;p.cleanup()}
   }
  }finally{signal?.removeEventListener('abort',cancel);await task.destroy().catch(()=>{})}return;
 }
 if(type==='SVG'){
  const png=await svgRaster(file,o,policy,signal),r=await waitWorker(await png.arrayBuffer(),'PNG',target,{...o,resize:0},policy,signal);r.metadata.note='Векторный SVG растеризован; исходный растровый ICC отсутствует.';onResult(resultFile(r,`${base}.${EXT[target]}`));return
 }
 if(canTryBlood(file,type,target,o,policy)){
  onProgress('Проверяем совместимость '+type+' с Blood');
  const pilot=await (bloodBatch?bloodBatch.convert(file,type,target,o,policy,signal,onProgress):tryBloodFile(file,type,target,o,policy,signal,onProgress));
  abortCheck(signal);
  if(pilot){onResult(resultFile(pilot,`${base}.${EXT[target]}`));return}
  onProgress(type+': используем обычный локальный кодек');
 }else onProgress('Читаем исходное изображение в локальном worker');
 const r=await waitWorker(file,type,target,o,policy,signal,onProgress);
 if(type==='JPEG'&&target==='PNG'||type==='PNG'&&target==='JPEG'){r.metadata.engine='imagemagick';r.metadata.note='ImageMagick: совместимая конвертация. '+(r.metadata.note||'Быстрый путь Blood не использован.');}
 if(['GIF','WebP'].includes(type)&&target==='PNG'){r.metadata.engine='imagemagick';r.metadata.note='Обычный локальный кодек. Если исходник анимирован, PNG содержит только первый кадр. '+(r.metadata.note||'');}
 abortCheck(signal);onResult(resultFile(r,`${base}.${EXT[target]}`));
}
export {inspectFile,limits};
