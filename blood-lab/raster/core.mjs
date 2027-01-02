import {bloodDecode} from '../jpeg/core.mjs';
import {jpegMetadata,orientXY} from '../jpeg/png-convert.mjs';
import {parsePNG,chunk,pngICC,dpiOf,decodeRows} from '../../png-depth.mjs';
import {densityChunkData} from '../../png-exif.mjs';
export const RASTER_HASH='8485ec299f798e8c24df051807e3188498a3267197088ae7279ed29f36d82fec';
const MiB=1048576,SIG=Uint8Array.of(137,80,78,71,13,10,26,10);
const join=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out};
const equal=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const near=(a,b)=>!a&&!b||!!a&&!!b&&Math.abs(a.x-b.x)<=.06&&Math.abs(a.y-b.y)<=.06;
export async function makeBloodRaster(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==RASTER_HASH)throw Error('Неверная контрольная сумма Blood raster.');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)throw Error('Неожиданные импорты Blood raster.');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function encodeBloodPNG(e,pixels,w,h,orientation=1,gray=false){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>4_000_000||pixels.length!==w*h*4||orientation<1||orientation>8||!Number.isInteger(orientation))throw Error('Некорректный растр.');
 const cap=pixels.length+Math.max(w,h)+65536,p=e.blood_alloc(pixels.length,16)>>>0;
 if(!p)throw Error('Недостаточно памяти Blood.');
 let q=0;
 try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||q+cap>e.memory.buffer.byteLength||p+pixels.length>e.memory.buffer.byteLength)throw Error('Недостаточно памяти Blood.');
  let t=performance.now();new Uint8Array(e.memory.buffer,p,pixels.length).set(pixels);const copyIn=performance.now()-t;
  t=performance.now();const n=e.encode_png(p,pixels.length,w,h,orientation,Number(gray),q,cap);const encodeMs=performance.now()-t;
  if(n<=0||n>cap)throw Error('Blood PNG: ошибка '+n);
  t=performance.now();const bytes=new Uint8Array(e.memory.buffer,q,n).slice();const copyMs=copyIn+performance.now()-t;
  return {bytes,encodeMs,copyMs};
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,pixels.length);}
}
export function compressBloodICC(e,icc){
 if(icc.length<128||icc.length>8*MiB)throw Error('Некорректный ICC.');
 const cap=icc.length+65536,p=e.blood_alloc(icc.length,16)>>>0;
 if(!p)throw Error('Недостаточно памяти Blood.');
 let q=0;
 try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||q+cap>e.memory.buffer.byteLength||p+icc.length>e.memory.buffer.byteLength)throw Error('Недостаточно памяти Blood.');
  new Uint8Array(e.memory.buffer,p,icc.length).set(icc);
  const n=e.compress_icc(p,icc.length,q,cap);
  if(n<=0||n>cap)throw Error('Blood ICC: ошибка '+n);
  return new Uint8Array(e.memory.buffer,q,n).slice();
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,icc.length);}
}
export function nativeBloodPNG(e,bytes){
 const m=jpegMetadata(bytes),{pixels,decodeMs,copyMs}=bloodDecode(e,bytes,m);
 const native=encodeBloodPNG(e,pixels,m.width,m.height,m.orientation,m.components===1);
 const p=parsePNG(native.bytes),ch=m.components===1?1:3;
 if(p.width!==m.w||p.height!==m.h||p.depth!==8||p.color!==(ch===1?0:2)||p.interlace!==0||p.list.some(c=>!['IHDR','IDAT','IEND'].includes(c.type)))throw Error('Непроверенный PNG от Blood.');
 // Container metadata is deliberately kept outside the experimental codec.
 // Blood compresses the original ICC bytes; JS only attaches the chunks.
 const parts=[SIG,p.list[0].raw];
 if(m.icc)parts.push(chunk('iCCP',join([new TextEncoder().encode('Original ICC'),Uint8Array.of(0,0),compressBloodICC(e,m.icc)])));
 if(m.dpi)parts.push(chunk('pHYs',densityChunkData(m.dpi)));
 parts.push(...p.list.slice(1).map(c=>c.raw));
 const png=join(parts);
 if(png.length>32*MiB)throw Error('PNG превышает допустимый размер.');
 const parsed=parsePNG(png),actualIcc=pngICC(parsed),actualDpi=dpiOf(parsed);
 if(!equal(m.icc,actualIcc)||!near(m.dpi,actualDpi))throw Error('PNG: метаданные не совпали.');
 // Independent JS decompression and exhaustive per-sample verification.
 const rows=decodeRows(parsed);
 for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){
  let sx=x,sy=y;if(m.orientation!==1)[sx,sy]=orientXY(x,y,m.width,m.height,m.orientation);
  const a=(sy*m.width+sx)*4,b=y*rows.stride+1+x*ch;
  if(pixels[a+3]!==255||ch===1&&(pixels[a]!==pixels[a+1]||pixels[a]!==pixels[a+2]))throw Error('JPEG: неожиданный тип пикселей.');
  for(let k=0;k<ch;k++)if(pixels[a+k]!==rows.raw[b+k])throw Error('PNG: образец пикселя не совпал.');
 }
 return {bytes:png,width:m.w,height:m.h,sourceDpi:m.dpi,dpi:actualDpi,icc:m.icc,orientation:m.orientation,decodeMs,encodeMs:native.encodeMs,copyMs:copyMs+native.copyMs};
}
