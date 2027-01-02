// Direct Blood BMP/TIFF8 decode and JPEG encode. Independently validate the
// source raster before evaluating the real JPEG against its white matte.
import {checkPNG8Input} from '../png8/core.mjs?v=0185';
import {strip} from '../png16/core.mjs?v=0185';
import {addJPEGMetadata} from '../pngjpeg/core.mjs?v=0184';
import {jpegMetadata} from '../jpeg/png-convert.mjs';
import {bloodDecode,inspectJPEG} from '../jpeg/core.mjs';
import {MAX_RESULTS} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const refuse=s=>{throw Error('Blood BMP/TIFF → JPEG: '+s)};
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const close=(a,b)=>!a&&!b||!!a&&!!b&&Math.abs(a.x-b.x)<=.06&&Math.abs(a.y-b.y)<=.06;
const numeric=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export const RASTERJPEG_HASH='e91bf946d895a70a7b3e6b23e925d7314bc4ec707a2928a7f88a349f9206c0cc';
export async function makeBloodRasterJPEG(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==RASTERJPEG_HASH)refuse('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)refuse('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleRasterJPEG(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['BMP','TIFF'].includes(type)&&target==='JPEG'&&file.size>0&&file.size<=24*MiB&&!options.resize&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkRasterJPEG(bytes,type,policy,options={}){
 const m=checkPNG8Input(bytes,type,policy,options);
 let outputDpi=null;
 if(m.dpi){
  outputDpi={x:Math.round(m.dpi.x),y:Math.round(m.dpi.y)};
  if(!close(m.dpi,outputDpi)||outputDpi.x<1||outputDpi.y<1||outputDpi.x>65535||outputDpi.y>65535)refuse('JPEG не передаст исходный DPI');
 }
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(32*m.width*m.height+bytes.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)refuse('лимит памяти');
 return {...m,outputDpi};
}
export function verifyRasterRGBA(m,rgba){
 if(rgba.length!==4*m.width*m.height)refuse('размер декодированного растра');
 if(m.type==='BMP'){
  for(let y=0;y<m.height;y++){const start=m.off+(m.top?y:m.height-1-y)*m.stride;
   for(let x=0;x<m.width;x++){
    let i;if(m.bits===24)i=start+3*x;
    else{const index=m.bits===8?m.bytes[start+x]:m.bits===4?(m.bytes[start+(x>>1)]>>(x%2===0?4:0))&15:(m.bytes[start+(x>>3)]>>(7-(x%8)))&1;
     if(index>=m.palette)refuse('индекс вне палитры');i=54+4*index}
    const j=(y*m.width+x)*4;
    if(rgba[j]!==m.bytes[i+2]||rgba[j+1]!==m.bytes[i+1]||rgba[j+2]!==m.bytes[i]||rgba[j+3]!==255)refuse('изменён пиксель BMP');
   }
  }
 }else{
  const prev=new Uint8Array(m.ch),row=m.width*m.ch,gray=m.ch<=2,alpha=m.ch===2||m.ch===4;
  for(let i=0;i<m.offsets.length;i++){
   const a=strip(m,i),y0=i*m.rps,nrows=Math.min(m.rps,m.height-y0);
   for(let y=0;y<nrows;y++){
    prev.fill(0);
    for(let x=0;x<m.width;x++){
     const j=(y0+y)*m.width*4+x*4,at=y*row+x*m.ch;
     for(let k=0;k<m.ch;k++){
      let v=a[at+k];if(m.predictor===2){v=(v+prev[k])&255;prev[k]=v}
      if(alpha&&k===m.ch-1){if(rgba[j+3]!==v)refuse('изменена альфа TIFF')}
      else if(gray){if(rgba[j]!==v||rgba[j+1]!==v||rgba[j+2]!==v)refuse('изменён серый сэмпл TIFF')}
      else if(rgba[j+k]!==v)refuse('изменён сэмпл TIFF');
     }
     if(!alpha&&rgba[j+3]!==255)refuse('неожиданная альфа TIFF');
    }
   }
  }
 }
 return m.width*m.height*m.ch;
}
export function scoreJPEG(source,jpeg){
 if(source.length!==jpeg.length||source.length%4)refuse('размер JPEG');
 let mse=0,max=0;
 for(let j=0;j<source.length;j+=4){
  const a=source[j+3];if(jpeg[j+3]!==255)refuse('JPEG с альфой');
  for(let k=0;k<3;k++){
   const v=Math.round((source[j+k]*a+255*(255-a))/255),delta=v-jpeg[j+k];
   mse+=delta*delta;max=Math.max(max,Math.abs(delta));
  }
 }
 return {psnr:mse===0?Infinity:10*Math.log10(255*255/(mse/(source.length*3/4))),max};
}
export function nativeRasterJPEG(e,input,m){
 const n=m.width*m.height*4,cap=Math.min(32*MiB,6*m.width*m.height+65536);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)refuse('недостаточно памяти');
 let d=0,q=0;
 try{
  d=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!q||p+input.length>e.memory.buffer.byteLength||d+n>e.memory.buffer.byteLength||q+cap>e.memory.buffer.byteLength)refuse('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.raster8_to_jpeg(p,input.length,m.width,m.height,m.type==='BMP'?1:2,d,n,q,cap);if(len<=0||len>cap)refuse('кодирование '+len);
  const rgba=new Uint8Array(e.memory.buffer,d,n).slice();
  return {bytes:addJPEGMetadata(new Uint8Array(e.memory.buffer,q,len),m),rgba};
 }finally{if(q)e.blood_free(q,cap);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export async function pilotRasterJPEG(input,type,policy,options={},init,report=()=>{}){
 const m=checkRasterJPEG(input,type,policy,options);report('Blood: '+type+' → JPEG (4:4:4)');
 const e=await init('rasterjpeg'),r=nativeRasterJPEG(e,input,m),j=jpegMetadata(r.bytes);
 if(r.bytes.length>MAX_RESULTS||r.bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS)||r.bytes.length>8*MiB)refuse('лимит результата');
 if(j.width!==m.width||j.height!==m.height||j.orientation!==1||!same(m.icc,j.icc)||!close(m.outputDpi,j.dpi))refuse('метаданные результата не совпали');
 verifyRasterRGBA(m,r.rgba);
 const decoded=bloodDecode(e,r.bytes,inspectJPEG(r.bytes)),score=scoreJPEG(r.rgba,decoded.pixels);
 if(score.psnr<30||score.max>120)refuse('проверка качества');
 return {bytes:r.bytes,mime:'image/jpeg',width:m.width,height:m.height,metadata:{sourceDpi:numeric(m.dpi),outputDpi:numeric(j.dpi),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,engine:'blood-raster-jpeg',quality:90,note:'Blood: '+type+' → JPEG (4:4:4) без промежуточного PNG. Проверены исходные сэмплы, DPI и ICC. JPEG использует сжатие с потерями.'+(m.alpha?' Прозрачность сведена на белый фон.':'')}};
}
