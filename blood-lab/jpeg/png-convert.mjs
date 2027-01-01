// Experimental JPEG -> PNG path: Blood decodes, JS arranges samples and
// encodes with the existing fflate dependency. No canvas or ICC relabeling.
import {inspectJPEG,bloodDecode} from './core.mjs';
import {chunk,parsePNG,pngICC,dpiOf,decodeRows} from '../../png-depth.mjs';
import {densityChunkData} from '../../png-exif.mjs';
import {zlibSync} from '../../vendor/fflate/fflate.mjs';
const SIG=Uint8Array.of(137,80,78,71,13,10,26,10), MiB=1048576;
const str=b=>String.fromCharCode(...b);
const eq=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const near=(a,b,t=.06)=>!a&&!b||!!a&&!!b&&Math.abs(a.x-b.x)<=t&&Math.abs(a.y-b.y)<=t;
const join=parts=>{const out=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));let p=0;for(const b of parts){out.set(b,p);p+=b.length}return out};
function exifMeta(b){
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),le=d.getUint16(0)===0x4949;
 if(b.length<14||(!le&&d.getUint16(0)!==0x4d4d)||d.getUint16(2,le)!==42)throw Error('JPEG: повреждён EXIF');
 const p=d.getUint32(4,le);if(p<8||p+2>b.length)throw Error('JPEG: неверный EXIF IFD');
 const n=d.getUint16(p,le);if(n>512||p+2+12*n+4>b.length)throw Error('JPEG: неверный EXIF IFD');
 let orientation=1,x,y,unit=2;const seen=new Set();
 for(let i=0;i<n;i++){
  const q=p+2+12*i,t=d.getUint16(q,le);if(![274,282,283,296].includes(t))continue;
  if(seen.has(t)||d.getUint32(q+4,le)!==1)throw Error('JPEG: неоднозначный EXIF');seen.add(t);
  const kind=d.getUint16(q+2,le);
  if(t===274||t===296){if(kind!==3)throw Error('JPEG: неверный EXIF');if(t===274)orientation=d.getUint16(q+8,le);else unit=d.getUint16(q+8,le)}
  else{if(kind!==5)throw Error('JPEG: неверный EXIF DPI');const a=d.getUint32(q+8,le);if(a<8||a+8>b.length||!d.getUint32(a+4,le))throw Error('JPEG: неверный EXIF DPI');const v=d.getUint32(a,le)/d.getUint32(a+4,le);if(t===282)x=v;else y=v}
 }
 if(orientation<1||orientation>8||![1,2,3].includes(unit))throw Error('JPEG: непонятная ориентация или единица плотности');
 if(unit!==1&&(x!==undefined||y!==undefined)&&!(x>0&&y>0))throw Error('JPEG: неполный EXIF DPI');
 const s=unit===3?2.54:1;
 return {orientation,dpi:unit!==1&&x>0&&y>0?{x:x*s,y:y*s}:null};
}
export function jpegMetadata(b){
 const info=inspectJPEG(b);let p=2,jfif=null,exif=null,iccCount=0,components=0;const segments=new Map();
 while(p<b.length){
  p++;while(b[p]===255)p++;const marker=b[p++];if(marker===218||marker===217)break;if(marker===1||marker>=208&&marker<=215)continue;
  const n=b[p]*256+b[p+1],a=b.subarray(p+2,p+n);p+=n;
  if(marker===192||marker===194)components=a[5];
  if(marker===224&&str(a.subarray(0,5))==='JFIF\0'){
   if(a.length<14||jfif)throw Error('JPEG: некорректный JFIF');const u=a[7],x=a[8]*256+a[9],y=a[10]*256+a[11];if(u>2||!x||!y)throw Error('JPEG: некорректный JFIF DPI');
   jfif={dpi:u?{x:x*(u===2?2.54:1),y:y*(u===2?2.54:1)}:null};
  }
  if(marker===225&&str(a.subarray(0,6))==='Exif\0\0'){if(exif)throw Error('JPEG: несколько EXIF');exif=exifMeta(a.subarray(6))}
  if(marker===226&&str(a.subarray(0,12))==='ICC_PROFILE\0'){
   const i=a[12],count=a[13];if(a.length<15||!i||!count||i>count||segments.has(i)||iccCount&&count!==iccCount)throw Error('JPEG: повреждён сегмент ICC');iccCount=count;segments.set(i,a.subarray(14));
  }
 }
 if(jfif?.dpi&&exif?.dpi&&!near(jfif.dpi,exif.dpi,.11))throw Error('JPEG: противоречие между JFIF и EXIF DPI');
 let icc=null;
 if(iccCount){
  if(segments.size!==iccCount)throw Error('JPEG: неполный ICC');const parts=Array.from({length:iccCount},(_,i)=>segments.get(i+1));
  if(parts.reduce((n,a)=>n+a.length,0)>8*MiB)throw Error('JPEG: слишком большой ICC');
  icc=join(parts);
  if(icc.length<128||new DataView(icc.buffer).getUint32(0)!==icc.length||str(icc.subarray(36,40))!=='acsp'||str(icc.subarray(16,20))!==(components===1?'GRAY':'RGB '))throw Error('JPEG: несовместимый ICC');
 }
 const orientation=exif?.orientation||1,swap=orientation>=5,d=jfif?.dpi||exif?.dpi||null;
 return {...info,components,orientation,icc,dpi:swap&&d?{x:d.y,y:d.x}:d,w:swap?info.height:info.width,h:swap?info.width:info.height};
}
// Read source coordinates from oriented output coordinates; no interpolation.
export function orientXY(x,y,w,h,o){
 switch(o){case 2:return [w-1-x,y];case 3:return [w-1-x,h-1-y];case 4:return [x,h-1-y];case 5:return [y,x];case 6:return [y,h-1-x];case 7:return [w-1-y,h-1-x];case 8:return [w-1-y,x];default:return [x,y]}
}
export function bloodPNG(e,bytes){
 const meta=jpegMetadata(bytes),{w,h,width,height,orientation,icc,dpi,components}=meta;
 const {pixels}=bloodDecode(e,bytes,meta),ch=components===1?1:3,stride=w*ch+1;
 const raw=new Uint8Array(stride*h);
 // Sub filter, straightforward exact samples; avoids creating a second full RGBA image.
 for(let y=0;y<h;y++){
  const start=y*stride;raw[start]=1;let r=0,g=0,b=0;
  for(let x=0;x<w;x++){
   let sx=x,sy=y;if(orientation!==1)[sx,sy]=orientXY(x,y,width,height,orientation);
   const i=(sy*width+sx)*4,j=start+1+x*ch,R=pixels[i],G=pixels[i+1],B=pixels[i+2];
   raw[j]=R-r;r=R;
   if(ch===3){raw[j+1]=G-g;raw[j+2]=B-b;g=G;b=B}
   else if(R!==G||R!==B)throw Error('JPEG: неожиданное преобразование серого');
   if(pixels[i+3]!==255)throw Error('JPEG: неожиданный альфа-канал');
  }
 }
 const head=new Uint8Array(13),d=new DataView(head.buffer);d.setUint32(0,w);d.setUint32(4,h);head[8]=8;head[9]=ch===1?0:2;
 const parts=[SIG,chunk('IHDR',head)];
 if(icc)parts.push(chunk('iCCP',join([new TextEncoder().encode('Original ICC'),Uint8Array.of(0,0),zlibSync(icc)])));
 if(dpi)parts.push(chunk('pHYs',densityChunkData(dpi)));
 parts.push(chunk('IDAT',zlibSync(raw,{level:3})),chunk('IEND',new Uint8Array()));
 const png=join(parts);if(png.length>32*MiB)throw Error('JPEG Lab: PNG превышает 32 МиБ');
 // Verify actual serialized result, not just the input values.
 const p=parsePNG(png),actualIcc=pngICC(p),actualDpi=dpiOf(p);
 if(p.width!==w||p.height!==h||!eq(icc,actualIcc)||!near(dpi,actualDpi)||p.list.some(c=>['eXIf','tEXt','iTXt','zTXt'].includes(c.type)))throw Error('PNG: метаданные не прошли проверку');
 const rows=decodeRows(p);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let sx=x,sy=y;if(orientation!==1)[sx,sy]=orientXY(x,y,width,height,orientation);
  const i=(sy*width+sx)*4,j=y*rows.stride+1+x*ch;
  for(let k=0;k<ch;k++)if(rows.raw[j+k]!==pixels[i+k])throw Error('PNG: не совпали пиксели после записи');
 }
 return {bytes:png,width:w,height:h,dpi:actualDpi,sourceDpi:dpi,icc,orientation};
}
