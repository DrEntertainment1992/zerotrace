// Explicit compatibility conversion for supported 16-bit PNG sources.
// Keep the strict ordinary ImageMagick path unchanged. Only the user's
// explicit opt-in permits lower precision and unsupported metadata loss.
import {prepareJPEG16} from './jpeg16.mjs?v=0184';
import {parsePNG,pngICC,chunk} from './png-depth.mjs';
import {densityChunkData} from './png-exif.mjs';
import {standardSRGB} from './srgb-reference.js';
const SIG=Uint8Array.of(137,80,78,71,13,10,26,10);
const TARGETS=new Set(['JPEG','TIFF','WebP','AVIF','ICO']);
const same=(a,b)=>a?.length===b?.length&&a.every((v,i)=>v===b[i]);
function join(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}
export function prepareHDRRaster(input,target,{allowLoss=false,mobile=false}={}){
 if(!TARGETS.has(target))throw Error('Неподдерживаемый совместимый формат');
 if(!allowLoss)throw Error('Подтвердите преобразование 16-битного PNG в 8 бит в предупреждении под файлом.');
 return adaptPrepared(prepareJPEG16(input,{allowLoss:true,mobile}),target);
}
export async function prepareHDRRasterAuto(input,target,{allowLoss=false,mobile=false,policy,options={},init}={}){
 if(!allowLoss||!TARGETS.has(target))return prepareHDRRaster(input,target,{allowLoss,mobile});
 if(options.disableBlood!==true&&policy){try{
  const {prepareBloodHDR,loadBloodHDR}=await import('./blood-lab/hdr/core.mjs?v=0184');
  const prepared=await prepareBloodHDR(input,policy,options,init||loadBloodHDR);
  return adaptPrepared(prepared,target);
 }catch{/* Same old explicit-consent conversion on an unsupported input or WASM failure. */}}
 return prepareHDRRaster(input,target,{allowLoss,mobile});
}
function adaptPrepared(prepared,target){
 const png=parsePNG(prepared.bytes),profile=pngICC(png);
 const removeDpi=['WebP','AVIF','ICO'].includes(target)&&!!prepared.dpi;
 const removeICC=target==='ICO'&&!!profile;
 if(removeICC&&!same(profile,standardSRGB()))throw Error('ICO не может гарантировать исходный нестандартный ICC. Выберите JPEG, TIFF или PDF.');
 // JPEG's JFIF density fields are integral; make the difference explicit.
 const roundDpi=target==='JPEG'&&prepared.dpi&&
   (Math.abs(Math.round(prepared.dpi.x)-prepared.dpi.x)>.06||Math.abs(Math.round(prepared.dpi.y)-prepared.dpi.y)>.06);
 let replacementDpi=roundDpi?{x:Math.round(prepared.dpi.x),y:Math.round(prepared.dpi.y)}:null;
 if(replacementDpi&&(!replacementDpi.x||!replacementDpi.y||replacementDpi.x>65535||replacementDpi.y>65535))throw Error('DPI выходит за пределы JPEG');
 if(removeDpi||removeICC||roundDpi){
  const keep=png.list.filter(c=>!(removeDpi&&c.type==='pHYs')&&!(roundDpi&&c.type==='pHYs')&&!(removeICC&&['iCCP','sRGB','gAMA','cHRM'].includes(c.type)));
  const header=keep.shift();
  prepared.bytes=join([SIG,header.raw,...(removeICC?[chunk('sRGB',Uint8Array.of(0))]:[]),...(roundDpi?[chunk('pHYs',densityChunkData(replacementDpi))]:[]),...keep.map(c=>c.raw)]);
 }
 return {...prepared,removeDpi,removeICC,roundDpi:!!roundDpi,target};
}
const dpi=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export function describeHDRRaster(result,p){
 const m=result.metadata;
 m.sourceDepth=16;m.sourceDpi=dpi(p.dpi);
 m.hdrColorMode=p.removeICC?'untagged-srgb':p.colorConverted?'converted':'preserved';
 if(p.colorConverted||p.removeICC)m.iccPreserved=false;
 if(p.removeDpi)m.outputDpi=null;
 if(p.removeICC){m.iccPresent=false;m.profileBytes=0;}
 m.note=(p.engine==='blood-hdr'?'Blood: обработка цвета HDR/cICP. ':'')+'PNG 16 бит → '+p.target+' 8 бит. '+(p.hdr?'HDR преобразован в SDR sRGB; яркость и цветовой охват изменены. ':p.colorConverted?'Цветовое кодирование преобразовано в sRGB. ':p.removeICC?'Точность пикселей снижена. ':'Точность пикселей снижена; совместимый ICC сохранён, если присутствовал. ')+(p.removeDpi?'Физический DPI не сохраняется в этом формате. ':p.roundDpi?'DPI округлён до целого для JPEG. ':'')+(p.removeICC?'ICO использует sRGB без гарантии встроенного ICC. ':'')+(p.target==='JPEG'&&p.alpha?'Прозрачность сведена на белый фон. ':'')+(p.target==='ICO'?'Размер изменён до размера значка. ':'')+'Исходный файл не изменён.';
 return result;
}
