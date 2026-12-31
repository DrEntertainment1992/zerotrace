import {MIN_TEXT_SIZE,MAX_TEXT_SIZE} from './text-objects.mjs?v=0156';
import {PDFDocument,PDFName,PDFObjectCopier,degrees,rgb} from './vendor/pdf-lib/pdf-lib.mjs';
import {assertStaticPDF} from './merge-core.mjs?v=014';
import {inspectPDFColor} from './pdf-color.js?v=013';
import {MiB} from './formats.js';
const n=s=>PDFName.of(s);
export const MAX_PAGES=30,MAX_INPUT=20*MiB,MAX_OUTPUT=60*MiB,MAX_OPS=200;
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
export function rectangle(a,b){return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}}
export function colorRGB(hex){if(!/^#[0-9a-f]{6}$/i.test(hex))throw Error('Недопустимый цвет');return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)}
export function validateOperation(o,width,height){
 if(!o||!finite(o.x,0,width)||!finite(o.y,0,height))throw Error('Правка за пределами страницы');colorRGB(o.color);
 if(o.type==='erase'){if(!finite(o.w,.1,width-o.x+.00001)||!finite(o.h,.1,height-o.y+.00001))throw Error('Некорректная область стирания')}
 else if(o.type==='text'){if(typeof o.text!=='string'||!o.text.trim()||o.text.length>500||!finite(o.size,MIN_TEXT_SIZE,MAX_TEXT_SIZE))throw Error('Некорректный текст или размер')}
 else throw Error('Неизвестная правка');
}
export function rasterSize(width,height,dpi,mobile=false){
 if(![150,200,300,450,600].includes(dpi)||!finite(width,1,20000)||!finite(height,1,20000))throw Error('Неизвестный размер страницы');
 const w=Math.ceil(width*dpi/72),h=Math.ceil(height*dpi/72);
 if(w>16384||h>16384||w*h>(mobile?12000000:24000000))throw Error('Страница слишком велика для выбранного DPI. Выберите меньшую плотность явно.');return {w,h};
}
export async function inspectEditable(bytes){
 if(!bytes.length||bytes.length>MAX_INPUT)throw Error('PDF должен быть до 20 МиБ');
 const pdf=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true,ignoreEncryption:false});assertStaticPDF(pdf);
 if(pdf.getPageCount()<1||pdf.getPageCount()>MAX_PAGES)throw Error('Редактор поддерживает до 30 страниц');return pdf;
}
export function placement(v){
 const a=v.convertToPdfPoint(0,v.height),b=v.convertToPdfPoint(v.width,v.height);
 const angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
 return {x:a[0],y:a[1],angle};
}
export function paintOperations(ctx,ops,sx,sy){
 ctx.save();ctx.scale(sx,sy);ctx.textBaseline='alphabetic';
 for(const o of ops){ctx.fillStyle=o.color;if(o.type==='erase'){ctx.fillRect(o.x,o.y,o.w,o.h);continue}
  ctx.font=`${o.size}px EditorSans, sans-serif`;o.text.split('\n').forEach((line,i)=>ctx.fillText(line,o.x,o.y+o.size*(.93+i*1.25)));
 }ctx.restore();
}
// All original pages without eraser are copied as vector objects. Erased
// pages are replaced with a fresh RGB image page, not an obscuring overlay.
export async function exportEditedPDF(bytes,source,operations,{viewportFor,renderErased,dpi,mobile=false,fontkit,fontBytes,onProgress=()=>{},check=()=>{}}){
 const pages=source.getPageCount();let count=0;for(const ops of operations.values())count+=ops.length;if(!count||count>MAX_OPS)throw Error('Нет правок или превышен лимит 200 действий');
 const hasErase=[...operations.values()].some(list=>list.some(o=>o.type==='erase'));
 let color=null;if(hasErase){color=await inspectPDFColor(bytes,false);if(color.mixed)throw Error('В PDF смешанные цветовые пространства. Стирание без смены цвета заблокировано.')}
 const out=await PDFDocument.create({updateMetadata:false});let font=null,supported=null,profileRef=null,totalRaster=0;
 const hasText=[...operations.values()].some(list=>list.some(o=>o.type==='text'));
 if(hasText){if(!fontkit||!fontBytes)throw Error('Не удалось загрузить шрифт');out.registerFontkit(fontkit);font=await out.embedFont(fontBytes,{subset:true});supported=new Set(font.getCharacterSet())}
 if(hasErase)profileRef=out.context.register(out.context.flateStream(color.icc,{N:3,Alternate:'DeviceRGB'}));
 const intent=source.catalog.get(n('OutputIntents'));if(intent)out.catalog.set(n('OutputIntents'),PDFObjectCopier.for(source.context,out.context).copy(intent));
 let rasterPages=0,vectorPages=0;const images=[];
 const copiedIndices=Array.from({length:pages},(_,i)=>i).filter(i=>!(operations.get(i)||[]).some(o=>o.type==='erase'));
 const copiedPages=await out.copyPages(source,copiedIndices),copies=new Map(copiedIndices.map((i,j)=>[i,copiedPages[j]]));
 for(let i=0;i<pages;i++){
  check();onProgress(i+1,pages);const ops=operations.get(i)||[];
  if(!ops.length){out.addPage(copies.get(i));continue}
  const v=await viewportFor(i);ops.forEach(o=>validateOperation(o,v.width,v.height));
  for(const o of ops)if(o.type==='text')for(const c of o.text)if(c!=='\n'&&!supported.has(c.codePointAt(0)))throw Error('Шрифт не содержит символ: '+c);
  if(ops.some(o=>o.type==='erase')){
   const dims=rasterSize(v.width,v.height,dpi,mobile);const png=await renderErased(i,ops,dims,dpi);check();totalRaster+=png.byteLength;if(totalRaster>MAX_OUTPUT)throw Error('Результат превысит 60 МиБ');
   const img=await out.embedPng(png);if(img.width!==dims.w||img.height!==dims.h)throw Error('Растр не соответствует выбранному DPI');const p=out.addPage([v.width,v.height]);p.drawImage(img,{x:0,y:0,width:v.width,height:v.height});images.push(img);rasterPages++;
  }else{
   const p=copies.get(i);out.addPage(p);const {angle}=placement(v),unit=v.userUnit||1;
   for(const o of ops){const c=rgb(...colorRGB(o.color));o.text.split('\n').forEach((line,j)=>{if(!line)return;const [x,y]=v.convertToPdfPoint(o.x,o.y+o.size*(.93+j*1.25));p.drawText(line,{x,y,size:o.size/unit,font,color:c,rotate:degrees(angle)})})}
   vectorPages++;
  }
 }
 await out.flush();for(const img of images){const stream=out.context.lookup(img.ref);stream.dict.set(n('ColorSpace'),out.context.obj([n('ICCBased'),profileRef]))}
 check();const result=await out.save({useObjectStreams:true,addDefaultPage:false,updateFieldAppearances:false});check();if(result.byteLength>MAX_OUTPUT)throw Error('Готовый PDF превышает 60 МиБ');
 return {bytes:result,rasterPages,vectorPages,profile:color?.mode||null};
}
