import {inspectJPEG,bloodDecode,diff,MAX_BYTES} from './core.mjs';
export const MAX_FILES=8, MAX_BATCH_BYTES=32*1024*1024, REPEATS=5;
export function validateBatch(files,repeat=false){
 if(!Array.isArray(files)||files.length>MAX_FILES)throw Error('JPEG Lab: до 8 файлов за тест.');
 if(repeat&&files.length)throw Error('Сначала сбросьте выбранные файлы.');
 if(files.some(f=>!Number.isSafeInteger(f.size)||f.size<4||f.size>MAX_BYTES))throw Error('JPEG Lab: каждый файл от 4 байт до 8 МиБ.');
 if(files.reduce((n,f)=>n+f.size,0)>MAX_BATCH_BYTES)throw Error('JPEG Lab: до 32 МиБ за тест.');
 return files.length?files:Array(repeat?REPEATS:1).fill(null);
}
// One decode per image; count loading independently from measured codec work.
// Process serially, never holding the whole batch of decoded rasters.
export async function runBatch(sources,{read,initBlood,initMagick,decodeMagick,status=()=>{},now=()=>performance.now()}){
 let bloodInit=0,magickInit=0,blood=0,copy=0,bloodTotal=0,magick=0,pixelCount=0,exactPixels=0,alpha=0,max=0,weightedDiff=0;
 const rows=[];
 for(let i=0;i<sources.length;i++){
  const source=sources[i];status('JPEG '+(i+1)+' из '+sources.length+'…');
  const bytes=await read(source),info=inspectJPEG(bytes),count=info.width*info.height;
  const bi=await initBlood();bloodInit+=bi.ms;
  const b=bloodDecode(bi.exports,bytes,info);
  const mi=await initMagick();magickInit+=mi.ms;
  const t=now(),m=decodeMagick(bytes,info),mMs=now()-t;
  const comparison=diff(b.pixels,m);
  const total=b.decodeMs+b.copyMs;
  blood+=b.decodeMs;copy+=b.copyMs;bloodTotal+=total;magick+=mMs;
  pixelCount+=count;exactPixels+=Math.round(comparison.exact*count/100);alpha+=comparison.alpha;max=Math.max(max,comparison.max);weightedDiff+=comparison.mean*count;
  rows.push({name:source?.name||'Тестовый JPEG '+(i+1),width:info.width,height:info.height,size:bytes.length,tagged:info.tagged,blood:total,magick:mMs,comparison});
 }
 return {rows,blood,copy,bloodTotal,magick,bloodInit,magickInit,pixelCount,comparison:{exact:100*exactPixels/pixelCount,alpha,max,mean:weightedDiff/pixelCount}};
}
