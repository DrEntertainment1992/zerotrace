import {bloodPNG} from './png-convert.mjs';
import {diff} from './core.mjs';
import {convertMagick} from '../../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../../vendor/magick/index.js';
const policy={maxSide:8192,maxPixels:4_000_000,budget:128*1024*1024};
function readPNG(bytes){
 const s=new MagickReadSettings({format:'PNG'});s.setDefine('png:preserve-iCCP','true');
 return ImageMagick.read(bytes,s,im=>({width:im.width,height:im.height,icc:im.getColorProfile()?.data?.slice()||null,pixels:im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA'))}));
}
const same=(a,b)=>!a&&!b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const near=(a,b)=>!a&&!b||!!a&&!!b&&Math.abs(a.x-b.x)<=.06&&Math.abs(a.y-b.y)<=.06;
export function benchmarkPNG(e,bytes,status=()=>{}){
 status('Blood + fflate: создаём и проверяем PNG…');
 let t=performance.now(),b=bloodPNG(e,bytes),blood=performance.now()-t;
 status('ImageMagick: создаём и проверяем PNG…');
 t=performance.now();const m=convertMagick(bytes,'JPEG','PNG',{remaining:32*1048576},policy),magick=performance.now()-t;
 status('Сравниваем готовые PNG…');
 const a=readPNG(b.bytes),z=readPNG(m.bytes),dimensions=a.width===z.width&&a.height===z.height;
 if(!dimensions)throw Error('Готовые PNG имеют разные размеры.');
 const comparison=diff(a.pixels,z.pixels),icc=same(b.icc,a.icc)&&same(a.icc,z.icc),dpi=near(b.sourceDpi,m.metadata.sourceDpi)&&near(b.dpi,m.metadata.outputDpi);
 return {width:a.width,height:a.height,orientation:b.orientation,sourceDpi:b.sourceDpi,bloodDpi:b.dpi,magickDpi:m.metadata.outputDpi,profileBytes:b.icc?.length||0,icc,dpi,dimensions,comparison,blood,magick,bloodBytes:b.bytes,magickBytes:m.bytes};
}
