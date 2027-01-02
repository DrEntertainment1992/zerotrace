// Preservation-first native codec pipeline. No Canvas conversion of raster
// input; the compressed bytes go straight to ImageMagick's local decoder.
import {initializeImageMagick,ImageMagick,Magick,MagickReadSettings,MagickFormat,MagickColors,Gravity,AlphaAction,Density,DensityUnit,CompressionMethod,ColorSpace,ColorType,ResourceLimits} from './vendor/magick/index.js';
import {planSize,limits,MiB,MAX_RESULTS,imageInfo,icoFromPng} from './formats.js';
const MAP={JPEG:'JPEG',PNG:'PNG',WebP:'WEBP',TIFF:'TIFF',ICO:'ICO',AVIF:'AVIF',HEIC:'HEIC',GIF:'GIF',BMP:'BMP',PDF:'PDF'};
const MIME={JPEG:'image/jpeg',PNG:'image/png',WebP:'image/webp',TIFF:'image/tiff',ICO:'image/x-icon',AVIF:'image/avif',PDF:'application/pdf'};
export const EXT={JPEG:'jpg',PNG:'png',WebP:'webp',TIFF:'tiff',ICO:'ico',AVIF:'avif',PDF:'pdf'};
let initialized=false;
export async function initMagick(wasm=new URL('./vendor/magick/magick.wasm',import.meta.url),policy=limits()){
 if(initialized)return;
 await initializeImageMagick(wasm);
 ResourceLimits.width=BigInt(policy.maxSide);ResourceLimits.height=BigInt(policy.maxSide);
 ResourceLimits.area=BigInt(policy.maxPixels);ResourceLimits.memory=BigInt(policy.budget);
 ResourceLimits.disk=0n;ResourceLimits.listLength=30n;ResourceLimits.maxMemoryRequest=BigInt(policy.budget);
 ResourceLimits.maxProfileSize=8n*1024n*1024n;ResourceLimits.time=45n;
 initialized=true;
}
function exifDensity(data){
 if(!data||data.length<8)return null;let start=String.fromCharCode(...data.slice(0,6))==='Exif\0\0'?6:0;
 const d=new DataView(data.buffer,data.byteOffset+start,data.byteLength-start),le=d.getUint16(0)===0x4949;
 if(!le&&d.getUint16(0)!==0x4d4d||d.getUint16(2,le)!==42)return null;
 try{const off=d.getUint32(4,le),n=d.getUint16(off,le);let x,y,u;
 for(let i=0;i<n;i++){let p=off+2+i*12,tag=d.getUint16(p,le),type=d.getUint16(p+2,le),count=d.getUint32(p+4,le);if(count!==1)continue;
  if((tag===282||tag===283)&&type===5){let q=d.getUint32(p+8,le),v=d.getUint32(q,le)/(d.getUint32(q+4,le)||1);if(tag===282)x=v;else y=v}
  if(tag===296&&type===3)u=d.getUint16(p+8,le);
 }
 if(x>0&&y>0&&(u===2||u===3)){let scale=u===3?2.54:1;return{x:x*scale,y:y*scale}}
 }catch{}return null;
}
export function densityOf(im){
 const d=im.density,scale=d.units===DensityUnit.PixelsPerCentimeter?2.54:1;
 const native=(d.units===DensityUnit.PixelsPerInch||d.units===DensityUnit.PixelsPerCentimeter)&&d.x>0&&d.y>0?{x:d.x*scale,y:d.y*scale}:null;
 const exif=exifDensity(im.getProfile('exif')?.data);
 if(native&&exif&&(Math.abs(native.x-exif.x)>.11||Math.abs(native.y-exif.y)>.11))throw Error('Два разных значения DPI в исходном файле (EXIF и основной заголовок). Необходимо сначала устранить противоречие.');
 return native||exif;
}
const eq=(a,b)=>a?.length===b?.length&&(!a||a.every((v,i)=>v===b[i]));
function colorBytes(im){return im.getColorProfile()?.data?.slice()||null}
function near(a,b,t=.06){return a&&b&&Math.abs(a.x-b.x)<=t&&Math.abs(a.y-b.y)<=t}
function numericDensity(d){if(!d)return null;return {x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}}
function densityForTarget(im,target,d){
 if(!d)return;
 if(['WebP','AVIF','ICO'].includes(target))throw Error(`У ${target} нет совместимого поля физического DPI. Для сохранения плотности выберите JPEG, PNG, TIFF или PDF.`);
 const round=target==='JPEG'?{x:Math.round(d.x),y:Math.round(d.y)}:d;
 if(target==='JPEG'&&!near(round,d,.06))throw Error('JPEG не передаст дробное DPI без изменения. Выберите TIFF или PNG.');
 im.density=new Density(round.x,round.y,DensityUnit.PixelsPerInch);
}
function profileSpace(bytes){return bytes&&bytes.length>20?String.fromCharCode(...bytes.slice(16,20)):null}
function actualFormat(type){return MAP[type]||type}
function validateDeclaredProfile(type,b,icc){
 if(type==='PNG'){
  let p=8,found=false,srgb=false,gamma=null,chrm=null;const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
  while(p+12<=b.length){const n=d.getUint32(p),name=String.fromCharCode(...b.subarray(p+4,p+8)),q=p+8;if(q+n+4>b.length)break;
   if(name==='iCCP')found=true;if(name==='sRGB')srgb=true;
   if(name==='gAMA'&&n===4)gamma=d.getUint32(q);
   if(name==='cHRM'&&n===32)chrm=Array.from({length:8},(_,i)=>d.getUint32(q+4*i));
   if(name==='IDAT')break;p=q+n+4;
  }
  if(found&&!icc)throw Error('Встроенный PNG ICC не удалось прочитать; преобразование остановлено.');
  if(!icc&&!srgb&&(gamma!==null&&Math.abs(gamma-45455)>100||chrm&&chrm.some((v,i)=>Math.abs(v-[31270,32900,64000,33000,30000,60000,15000,6000][i])>100)))throw Error('PNG задаёт нестандартный цвет без ICC. Преобразование без смены цвета не гарантируется.');
 }
 if(type==='JPEG'&&!icc){
  let p=2;const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
  while(p+4<b.length&&b[p]===255){while(b[p]===255)p++;const marker=b[p++];if(marker===218||marker===217)break;if(marker===1||marker>=208&&marker<=215)continue;const n=d.getUint16(p);if(n<2||p+n>b.length)break;
   if(marker===226&&n>=16&&String.fromCharCode(...b.subarray(p+2,p+14))==='ICC_PROFILE\0')throw Error('Встроенный JPEG ICC не удалось прочитать; преобразование остановлено.');p+=n;
  }
 }
}
function blockColorSpace(im,icc,target,type,input){
 validateDeclaredProfile(type,input,icc);
 if(im.depth>8)throw Error('В текущем WASM-ядре Q8 нельзя гарантировать неизменность цвета 16-битного/HDR изображения. Конвертация остановлена.');
 const rgbLike=[ColorSpace.sRGB,ColorSpace.RGB,ColorSpace.Gray];
 const cmyk=im.colorSpace===ColorSpace.CMYK||profileSpace(icc)==='CMYK';
 if(cmyk&&!['JPEG','TIFF','PDF'].includes(target))throw Error('CMYK-профиль нельзя сохранить в выбранном формате без преобразования цветов. Выберите JPEG, TIFF или PDF.');
 if(icc&&target==='ICO')throw Error('ICO не гарантирует сохранение ICC-профиля. Выберите PNG, JPEG, TIFF или PDF.');
 if(icc&&profileSpace(icc)==='GRAY'&&['WebP','AVIF','ICO'].includes(target))throw Error('Преобразование оттенков серого с исходным ICC не гарантируется для этого формата.');
 if(!icc&&!rgbLike.includes(im.colorSpace)&&!cmyk)throw Error('Не удалось гарантировать сохранение исходного цветового пространства.');
 // AVIF/HEIF can specify non-sRGB primaries or HDR transfer without ICC.
 if((type==='HEIC'||type==='AVIF')&&!icc){
  const b=input,d=new DataView(b.buffer,b.byteOffset,b.byteLength);
  for(let i=0;i+11<b.length;i++)if(b[i]===110&&b[i+1]===99&&b[i+2]===108&&b[i+3]===120){
   const prim=d.getUint16(i+4),transfer=d.getUint16(i+6);if(![1,2].includes(prim)||![1,2,13].includes(transfer))throw Error('Исходник HEIF/AVIF имеет нестандартный цветовой охват или HDR без ICC. Преобразование без смены цветов не гарантируется.');
  }
 }
}
function ascii85(text){
 text=text.trim();if(text.startsWith('<~'))text=text.slice(2);let out=[],v=[];for(let i=0;i<text.length;i++){let c=text[i];if(c==='~')break;if(/\s/.test(c))continue;if(c==='z'&&v.length===0){out.push(0,0,0,0);continue;}let k=c.charCodeAt(0)-33;if(k<0||k>84)continue;v.push(k);if(v.length===5){let n=v.reduce((s,x)=>s*85+x,0);out.push((n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255);v=[]}}
 if(v.length){let len=v.length;while(v.length<5)v.push(84);let n=v.reduce((s,x)=>s*85+x,0);out.push(...[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255].slice(0,len-1))}
 return Uint8Array.from(out);
}
function verifyPDF(bytes,icc,w,h,d){
 const text=new TextDecoder('latin1').decode(bytes);
 const box=text.match(/\/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)/);
 if(!box)throw Error('PDF: не удалось проверить размер страницы');
 const pageW=Number(box[3])-Number(box[1]),pageH=Number(box[4])-Number(box[2]);
 if(d&&(Math.abs(pageW-w*72/d.x)>.15||Math.abs(pageH-h*72/d.y)>.15))throw Error('PDF: физический размер изменился');
 if(icc){
  let m=text.match(/\/ICCBased\s+(\d+)\s+0\s+R/);if(!m)throw Error('PDF: ICC-профиль не найден');
  let i=text.indexOf('\n'+m[1]+' 0 obj');if(i<0)throw Error('PDF: не удалось проверить ICC');let end=text.indexOf('endobj',i),seg=text.slice(i,end),stream=seg.match(/stream\r?\n([\s\S]*?)\r?\nendstream/);
  if(!stream||!seg.includes('/ASCII85Decode')||!eq(ascii85(stream[1]),icc))throw Error('PDF: профиль не прошёл проверку соответствия');
 }
 return {pageWidth:pageW,pageHeight:pageH};
}
function write(im,target){if(target==='PNG'&&colorBytes(im)){im.settings.setDefine('png:preserve-iCCP','true');im.settings.setDefine('png:exclude-chunk','sRGB');}return im.write(actualFormat(target),d=>d.slice())}
function encodeWithLimit(im,target,budget){
 if(target==='TIFF'&&im.width*im.height*4>MAX_RESULTS-4096)throw Error('Несжатый TIFF превысит лимит результата');
 const b=write(im,target);if(b.length>MAX_RESULTS||b.length>budget)throw Error('Результат превышает доступный лимит');return b;
}
export function convertMagick(input,type,target,options={},policy=limits()){
 if(!MAP[type]||!MAP[target])throw Error('Неподдерживаемая пара форматов');
 const declared=imageInfo(input,type);if((declared.bits||[]).some(b=>b>8))throw Error('16-битный/HDR исходник не поддерживается без потери точности.');
 const settings=new MagickReadSettings({format:actualFormat(type),frameIndex:0,frameCount:1});if(type==='PNG')settings.setDefine('png:preserve-iCCP','true');
 const encoded=ImageMagick.read(input,settings,im=>{
  if(options.pdfIcc){
   if(type!=='PNG'||!options.dpiOverride)throw Error('ICC растровой страницы можно назначить только sRGB Canvas.');
   im.removeProfile('icc');im.removeProfile('icm');
   // A Canvas created explicitly in sRGB already has the desired pixel values.
   // Expand grayscale/palette channel layout without relabeling wide-gamut data.
   if(im.colorSpace!==ColorSpace.sRGB)im.colorSpace=ColorSpace.sRGB;
   im.colorType=ColorType.TrueColor;im.settings.colorType=ColorType.TrueColor;
   im.settings.setDefine('png:color-type','2');
   im.setProfile('icc',options.pdfIcc);
   if(!eq(colorBytes(im),options.pdfIcc))throw Error('Не удалось встроить ICC растровой страницы.');
  }
  const originalIcc=colorBytes(im);let originalDpi=options.dpiOverride?{x:Number(options.dpiOverride),y:Number(options.dpiOverride)}:densityOf(im);
  const oldSpace=im.colorSpace,oldDepth=im.depth;
  blockColorSpace(im,originalIcc,target,type,input);
  if(im.width*im.height>policy.maxPixels||im.width>policy.maxSide||im.height>policy.maxSide)throw Error('Изображение превышает безопасные размеры');
  if(['JPEG','PNG','TIFF','WebP','AVIF','PDF','ICO'].includes(target)===false)throw Error('Выходной формат пока не поддерживается');
  
  // Remove EXIF/GPS/IPTC/XMP to protect privacy, but keep the exact ICC
  // profile and physical density. Auto-orientation applied before strip.
  if(im.orientation>=5&&im.orientation<=8&&originalDpi)originalDpi={x:originalDpi.y,y:originalDpi.x};if(im.orientation>1)im.autoOrient();
  for(const name of im.profileNames.slice())if(name.toLowerCase()!=='icc'&&name.toLowerCase()!=='icm')im.removeProfile(name);
  const actualDpi=target==='PDF'&&!originalDpi?{x:96,y:96}:originalDpi;densityForTarget(im,target,actualDpi);
  if(options.resize){
   const size=planSize({width:im.width,height:im.height},options,policy);if(size.width!==im.width||size.height!==im.height)im.resize(size.width,size.height);
  }
  if(target==='JPEG'&&im.hasAlpha){im.backgroundColor=MagickColors.White;im.alpha(AlphaAction.Remove)}
  if(type==='PNG'&&((target==='JPEG'&&options.jpeg16RGB===true)||(target==='TIFF'&&options.hdrRasterRGB===true))){const mode=im.hasAlpha?ColorType.TrueColorAlpha:ColorType.TrueColor;im.colorType=mode;im.settings.colorType=mode;}
  im.quality=Math.max(1,Math.min(100,Math.round((Number(options.quality)||.9)*100)));
  if(target==='PDF'&&options.losslessPDF)im.setCompression(CompressionMethod.Zip);
  let width=im.width,height=im.height,bytes;
  if(target==='ICO'){
   const size=Number(options.icon)||256;if(![32,64,128,256].includes(size))throw Error('Неподдерживаемый размер ICO');
   const scale=Math.min(size/width,size/height);im.resize(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));im.backgroundColor=MagickColors.Transparent;im.extent(size,size,Gravity.Center,MagickColors.Transparent);
   width=height=size;
   const png=write(im,'PNG'),head=new Uint8Array(22),d=new DataView(head.buffer);d.setUint16(2,1,true);d.setUint16(4,1,true);head[6]=head[7]=size===256?0:size;d.setUint16(10,1,true);d.setUint16(12,32,true);d.setUint32(14,png.length,true);d.setUint32(18,22,true);bytes=new Uint8Array(head.length+png.length);bytes.set(head);bytes.set(png,head.length);
  }else bytes=encodeWithLimit(im,target,Number(options.remaining)||MAX_RESULTS);
  if(bytes.length>MAX_RESULTS||bytes.length>(Number(options.remaining)||MAX_RESULTS))throw Error('Результат превышает лимит');
  return {bytes,width,height,originalDpi,originalIcc,oldSpace,oldDepth,actualDpi};
 });
 // Release the decoded source before opening the encoded output for ICC,
 // DPI and geometry verification. Never hold both pixel caches together.
 const {bytes,width,height,originalDpi,originalIcc,oldSpace,oldDepth,actualDpi}=encoded;
  let outDpi=null,iccOK=null,pdfPage=null;
  if(target==='PDF'){pdfPage=verifyPDF(bytes,originalIcc,width,height,actualDpi);outDpi=actualDpi;iccOK=originalIcc?true:null;}
  else if(target!=='ICO'){
   const outSettings=new MagickReadSettings({format:actualFormat(target),frameIndex:0,frameCount:1});if(target==='PNG')outSettings.setDefine('png:preserve-iCCP','true');
   ImageMagick.read(bytes,outSettings,out=>{
    outDpi=densityOf(out);let outIcc=colorBytes(out);
    if(originalIcc&&!eq(originalIcc,outIcc))throw Error('Выходной ICC-профиль изменился; результат не выдан');
    if(!originalIcc&&outIcc)throw Error('Выходной формат присвоил новый ICC-профиль; результат не выдан');
    if(originalDpi&&!near(originalDpi,outDpi))throw Error('После записи DPI изменился; результат не выдан');
    if(originalIcc&&oldSpace!==out.colorSpace&&!(oldSpace===ColorSpace.sRGB&&out.colorSpace===ColorSpace.RGB)&&!(oldSpace===ColorSpace.RGB&&out.colorSpace===ColorSpace.sRGB))throw Error('Цветовое пространство изменилось; результат не выдан');
    iccOK=originalIcc?true:null;
    if(out.width!==width||out.height!==height)throw Error('Размеры результата отличаются от ожидаемых');
   });
  }
  return {bytes,mime:MIME[target],width,height,metadata:{sourceDpi:numericDensity(originalDpi),outputDpi:numericDensity(outDpi),iccPresent:!!originalIcc,iccPreserved:iccOK,sourceDepth:oldDepth,sourceColorSpace:oldSpace,pdfPage,profileBytes:originalIcc?.length||0}};
}
