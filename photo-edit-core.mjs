// Screenshot/photo edits are applied to source-resolution pixels, not a resampled PDF.
import {ImageMagick,MagickReadSettings,ColorSpace,CompositeOperator,ColorProfile,ColorType} from './vendor/magick/index.js';
import {convertMagick,densityOf} from './magick-core.js?v=013';
import {detectBytes,imageInfo,planSize,MiB,limits} from './formats.js';
import {standardSRGB} from './srgb-reference.js';
export const PHOTO_TYPES=new Set(['PNG','JPEG','HEIC','AVIF','BMP','TIFF']);
const equal=(a,b)=>a?.length===b?.length&&(!a||a.every((x,i)=>x===b[i]));
function rgbaProfile(im){const p=im.getColorProfile()?.data?.slice()||null;if(p&&String.fromCharCode(...p.slice(16,20))!=='RGB ')throw Error('Для цветного редактирования нужен RGB-профиль. Исходный профиль не заменён.');return p}
function readPNG(bytes,fn){const s=new MagickReadSettings({format:'PNG',frameIndex:0,frameCount:1});s.setDefine('png:preserve-iCCP','true');return ImageMagick.read(bytes,s,fn)}
export function photoPolicy(p=limits()){return {...p,maxPixels:Math.min(p.maxPixels,p.mobile?12000000:24000000)}}
const chunkType=(b,p)=>String.fromCharCode(...b.subarray(p+4,p+8));
function pngChunks(b){let p=8,list=[];const d=new DataView(b.buffer,b.byteOffset,b.byteLength);while(p+12<=b.length){const size=d.getUint32(p),end=p+12+size;if(end>b.length)throw Error('Повреждён PNG');const type=chunkType(b,p);list.push({type,start:p,end,size});p=end;if(type==='IEND')break}return list}
export function physicalChunk(b){const items=pngChunks(b).filter(c=>c.type==='pHYs');if(items.length>1||items.some(x=>x.size!==9))throw Error('Некорректный pHYs PNG');return items.length?b.slice(items[0].start,items[0].end):null}
function crc32(b){let x=0xffffffff;for(const c of b){x^=c;for(let i=0;i<8;i++)x=x&1?(x>>>1)^0xedb88320:x>>>1}return (x^0xffffffff)>>>0}
function copyPhysical(b,chunk){if(chunk&&crc32(chunk.subarray(4,17))!==new DataView(chunk.buffer,chunk.byteOffset,chunk.byteLength).getUint32(17))throw Error('Повреждён pHYs PNG');const parts=[b.subarray(0,8)];for(const c of pngChunks(b)){if(c.type==='pHYs')continue;parts.push(b.subarray(c.start,c.end));if(c.type==='IHDR'&&chunk)parts.push(chunk)}const out=new Uint8Array(parts.reduce((a,x)=>a+x.length,0));let at=0;for(const x of parts){out.set(x,at);at+=x.length}return out}
export function normalizePhoto(bytes,requested=limits()){
 const p=photoPolicy(requested),type=detectBytes(bytes,'');if(!PHOTO_TYPES.has(type))throw Error('Поддерживаются PNG, JPEG, HEIC, AVIF, BMP и TIFF');if(bytes.length>20*MiB)throw Error('Изображение больше 20 МиБ');
 const info=imageInfo(bytes,type);planSize(info,{},p);if(type==='TIFF'&&info.pages!==1)throw Error('Многостраничный TIFF сначала разделите');
 if(type==='PNG'){let k=8,d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);while(k+12<=bytes.length){const size=d.getUint32(k),end=k+12+size;if(end>bytes.length)throw Error('Повреждён PNG');if(String.fromCharCode(...bytes.slice(k+4,k+8))==='acTL')throw Error('Анимированный PNG не поддерживается');k=end}}
 const r=convertMagick(bytes,type,'PNG',{quality:1,remaining:60*MiB},p);
 if(type==='PNG'){const phys=physicalChunk(bytes);if(phys){const d=new DataView(phys.buffer,phys.byteOffset,phys.byteLength),x=d.getUint32(8),y=d.getUint32(12),dpi=r.metadata.outputDpi;if(phys[16]===1&&dpi&&Math.abs(x*.0254-dpi.x)<.06&&Math.abs(y*.0254-dpi.y)<.06||phys[16]===0&&r.width===info.width&&r.height===info.height)r.bytes=copyPhysical(r.bytes,phys)}else if(!r.metadata.sourceDpi)r.bytes=copyPhysical(r.bytes,null)}
 readPNG(r.bytes,im=>rgbaProfile(im));return {...r,sourceType:type};
}
export function editPhoto(png,overlay,target='PNG',requested=limits()){
 const policy=photoPolicy(requested),info=imageInfo(png,'PNG'),mask=imageInfo(overlay,'PNG');planSize(info,{},policy);if(info.width!==mask.width||info.height!==mask.height||png.length>60*MiB||overlay.length>60*MiB)throw Error('Несовместимый размер слоя правок');
 const r=readPNG(png,im=>{
  const icc=rgbaProfile(im),dpi=densityOf(im),space=im.colorSpace;
  if(![ColorSpace.sRGB,ColorSpace.RGB,ColorSpace.Gray].includes(space))throw Error('Редактор поддерживает RGB-изображения');
  if(space===ColorSpace.Gray&&!icc)im.colorSpace=ColorSpace.sRGB;
  readPNG(overlay,layer=>{
   if(!layer.hasAlpha)throw Error('Слой правок должен быть прозрачным');
   // The canvas supplies actual sRGB values. Assign that profile only to the
   // new layer, then transform the layer into the source RGB profile.
   layer.removeProfile('icc');layer.removeProfile('icm');
   if(layer.colorSpace!==ColorSpace.sRGB)layer.colorSpace=ColorSpace.sRGB;
   if(icc){layer.setProfile(new ColorProfile(standardSRGB()));layer.setProfile(new ColorProfile(icc));if(!equal(layer.getColorProfile()?.data,icc))throw Error('Не удалось согласовать цвет нового слоя')}
   im.composite(layer,CompositeOperator.SrcOver);
  });
  if(icc&&!equal(rgbaProfile(im),icc))throw Error('Исходный ICC изменился');
  if(icc){im.settings.setDefine('png:preserve-iCCP','true');im.settings.setDefine('png:exclude-chunk','sRGB')}
  // Retain original alpha (if any), physical density and RGB encoding.
  const out=copyPhysical(im.write('PNG',b=>b.slice()),physicalChunk(png));if(out.length>60*MiB)throw Error('Результат больше 60 МиБ');
  readPNG(out,check=>{const outDpi=densityOf(check);if(check.width!==info.width||check.height!==info.height||!equal(rgbaProfile(check),icc)||!!dpi!==!!outDpi||dpi&&(Math.abs(dpi.x-outDpi.x)>.06||Math.abs(dpi.y-outDpi.y)>.06))throw Error('DPI, ICC или размеры изменились. Результат остановлен.')});
  return {bytes:out,width:info.width,height:info.height,metadata:{sourceDpi:dpi,outputDpi:dpi,iccPresent:!!icc,iccPreserved:!!icc},mime:'image/png'};
 });
 if(target==='PNG')return r;if(target==='PDF')return convertMagick(r.bytes,'PNG','PDF',{quality:1,losslessPDF:true,remaining:60*MiB},policy);throw Error('Неизвестный формат результата');
}

export function prepareMove8(png){
 const before=physicalChunk(png),profile=readPNG(png,im=>rgbaProfile(im));const out=readPNG(png,im=>{
 const alpha=im.hasAlpha;if(im.colorSpace===ColorSpace.Gray&&!profile)im.colorSpace=ColorSpace.sRGB;
 im.colorType=alpha?ColorType.TrueColorAlpha:ColorType.TrueColor;im.settings.setDefine('png:color-type',alpha?'6':'2');im.settings.setDefine('png:bit-depth','8');im.settings.setDefine('png:preserve-iCCP','true');if(profile)im.settings.setDefine('png:exclude-chunk','sRGB');
 return copyPhysical(im.write('PNG',b=>b.slice()),before)});
 readPNG(out,im=>{if(!equal(rgbaProfile(im),profile))throw Error('ICC изменился при подготовке слоя')});return out
}
