import {MiB,limits} from './formats.js';
const LARGE_RASTER=new Set(['JPEG','PNG','TIFF','BMP','WebP','HEIC','AVIF','PDF']);
export function converterFileLimit(type,policy=limits()){
 if(type==='SVG')return 5*MiB;
 if(LARGE_RASTER.has(type)||type===undefined)return (policy.mobile?60:100)*MiB;
 return 30*MiB;
}
export function checkConverterSize(size,type,policy=limits()){
 if(!Number.isSafeInteger(size)||size<=0)throw Error('Пустой или некорректный файл.');
 const cap=converterFileLimit(type,policy);
 if(size>cap)throw Error((type||'Файл')+': размер '+(size/MiB).toFixed(2)+' МиБ превышает предел '+cap/MiB+' МиБ.');
 return cap;
}
