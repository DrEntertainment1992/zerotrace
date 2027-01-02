// Conservative single-image ICO input. Decode standard PNG or bottom-up DIB
// (BI_RGB + AND mask) in Blood, then encode directly, never via Canvas.
import {checkTIFF8Input} from '../tiff8/core.mjs?v=0195';
import {verifySourceRGBA,verifyWebP} from '../webpencode/core.mjs?v=0197';
import {verifyTIFFSamples} from '../tiff16/core.mjs?v=0194';
import {scoreJPEG} from '../rasterjpeg/core.mjs?v=0190';
import {jpegMetadata} from '../jpeg/png-convert.mjs';
import {bloodDecode,inspectJPEG} from '../jpeg/core.mjs';
import {parsePNG,decodeRows,pngICC,dpiOf} from '../../png-depth.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood ICO: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const PNG_SIG=[137,80,78,71,13,10,26,10];
const targets={PNG:1,TIFF:2,JPEG:3,WebP:4};
const valid=(target,options)=>target==='PNG'||target==='TIFF'||target==='JPEG'&&(!options.quality||Math.abs(Number(options.quality)-.9)<1e-8)||target==='WebP'&&Number(options.quality)===1;
export const ICOD_HASH='f8ea04a3d267870f22f25df4a3acd8b42f95ef67e69136289a4a492058868aad';
export async function makeBloodICOD(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==ICOD_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleICOD(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='ICO'&&valid(target,options)&&file.size>0&&file.size<=8*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkICODInput(bytes,target,policy,options={}){
 if(!valid(target,options)||options.resize||options.pdfIcc||options.dpiOverride||bytes.length<22||bytes.length>8*MiB)fail('режим или размер');
 const d=view(bytes),w=bytes[6]||256,h=bytes[7]||256,colors=bytes[8],planes=d.getUint16(10,true),dirBits=d.getUint16(12,true),length=d.getUint32(14,true),offset=d.getUint32(18,true);
 if(d.getUint16(0,true)!==0||d.getUint16(2,true)!==1||d.getUint16(4,true)!==1||bytes[9]||planes>1||offset!==22||offset+length!==bytes.length||length<13)fail('требуется один корректный значок без лишних данных');
 const payload=bytes.subarray(offset);let m={width:w,height:h,ow:w,oh:h,orientation:1,icc:null,dpi:null,kind:targets[target],payload,target};
 if(PNG_SIG.every((v,i)=>payload[i]===v)){
  const p=checkTIFF8Input(payload,policy,options);
  if(p.p.width!==w||p.p.height!==h||p.icc||p.dpi||p.assigned||p.p.list.some(x=>x.type==='eXIf')||colors||![0,8,24,32,p.ch*8].includes(dirBits))fail('непроверенный PNG внутри ICO или DPI/ICC');
  m={...m,p:p.p,ch:p.ch,bits:0,alpha:p.ch===2||p.ch===4};
 }else{
  if(payload.length<40)fail('неполный DIB');
  const v=view(payload),bits=v.getUint16(14,true),used=v.getUint32(32,true),declared=v.getUint32(20,true);
  if(v.getUint32(0,true)!==40||v.getInt32(4,true)!==w||v.getInt32(8,true)!==2*h||v.getUint16(12,true)!==1||v.getUint32(16,true)!==0||v.getInt32(24,true)||v.getInt32(28,true)||![1,4,8,24,32].includes(bits)||dirBits&&dirBits!==bits)fail('непроверенная структура DIB');
  const palette=bits<24?(used||2**bits):0;
  if(bits<24&&palette>2**bits||bits>=24&&used||v.getUint32(36,true)>palette||colors&&colors!==palette)fail('палитра DIB');
  const off=40+4*palette,stride=Math.ceil(w*bits/32)*4,mask=off+h*stride,maskStride=Math.ceil(w/32)*4;
  if(mask+h*maskStride!==payload.length||declared&&declared!==h*stride&&declared!==h*(stride+maskStride))fail('длина XOR/AND DIB');
  for(let i=0;i<palette;i++)if(payload[40+i*4+3])fail('непроверенная альфа палитры');
  let alpha=false,nonzero=false;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const flag=(payload[mask+y*maskStride+(x>>3)]>>(7-(x&7)))&1;
   const a=bits===32?payload[off+y*stride+x*4+3]:flag?0:255;
   if(bits===32&&flag&&a)fail('конфликт альфы и AND-маски');
   if(a!==255)alpha=true;if(a)nonzero=true;
  }
  if(bits===32&&!nonzero)fail('неоднозначная нулевая альфа 32-битного ICO');
  const ch=alpha?4:3;
  m={...m,ch,bits,alpha,off,stride,mask,maskStride,palette,p:{width:w,height:h,depth:8,color:alpha?6:2}};
 }
 planSize(m,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(40*w*h+bytes.length+16*MiB+retained>policy.budget)fail('лимит памяти');
 return m;
}
export function verifyICODSource(m,rgba){
 if(rgba.length!==4*m.width*m.height)fail('размер декодированной иконки');
 if(m.bits===0){verifySourceRGBA({...m,type:'PNG'},rgba);return}
 const {payload:b,width:w,height:h,bits,off,stride,mask,maskStride,palette}=m;
 for(let y=0;y<h;y++){
  const row=h-y-1,base=off+row*stride,ma=mask+row*maskStride;
  for(let x=0;x<w;x++){
   let c;
   if(bits>=24)c=base+x*(bits/8);
   else{const i=bits===8?b[base+x]:bits===4?((b[base+(x>>1)]>>(x%2===0?4:0))&15):((b[base+(x>>3)]>>(7-(x%8)))&1);
    if(i>=palette)fail('индекс вне палитры');c=40+i*4;}
   const a=bits===32?b[c+3]:((b[ma+(x>>3)]>>(7-(x%8)))&1)?0:255,j=(y*w+x)*4;
   if(rgba[j]!==b[c+2]||rgba[j+1]!==b[c+1]||rgba[j+2]!==b[c]||rgba[j+3]!==a)fail('изменён пиксель ICO');
  }
 }
}
function verifyPNG(bytes,m,rgba){
 const p=parsePNG(bytes),n=p.list.reduce((a,c)=>a+c.raw.length,8);
 if(n!==bytes.length||p.width!==m.width||p.height!==m.height||p.depth!==8||![2,6].includes(p.color)||p.interlace||pngICC(p)||dpiOf(p)||p.list.some(c=>!['IHDR','IDAT','IEND'].includes(c.type)))fail('неверный выходной PNG');
 const {raw,stride,ch}=decodeRows(p);
 for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
  const i=y*stride+1+x*ch,j=4*(y*m.width+x);
  if(raw[i]!==rgba[j]||raw[i+1]!==rgba[j+1]||raw[i+2]!==rgba[j+2]||(ch===4?raw[i+3]:255)!==rgba[j+3])fail('изменён пиксель PNG');
 }
}
function tiffRows(m,rgba){
 const stride=m.width*m.ch+1,raw=new Uint8Array(stride*m.height);
 for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
  const i=y*stride+1+x*m.ch,j=4*(y*m.width+x);
  if(m.ch<=2){raw[i]=rgba[j];if(m.ch===2)raw[i+1]=rgba[j+3]}
  else for(let k=0;k<m.ch;k++)raw[i+k]=rgba[j+k];
 }
 return {raw,stride};
}
export function nativeICOD(e,m){
 const n=m.width*m.height*4,cap=Math.min(2*MiB,n*2+65536),input=m.payload;
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let d=0,q=0;
 try{
  d=e.blood_alloc(n,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!q||Math.max(p+input.length,d+n,q+cap)>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.ico_to_raster(p,input.length,m.width,m.height,m.bits,m.kind,m.ch,d,n,q,cap);if(len<=0||len>cap)fail('кодирование '+len);
  const rgba=new Uint8Array(e.memory.buffer,d,n).slice(),bytes=new Uint8Array(e.memory.buffer,q,len).slice();
  verifyICODSource(m,rgba);
  return {bytes,rgba};
 }finally{if(q)e.blood_free(q,cap);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export function verifyICODResult(e,m,r){
 if(m.target==='PNG')verifyPNG(r.bytes,m,r.rgba);
 else if(m.target==='TIFF')verifyTIFFSamples(r.bytes,m,8,tiffRows(m,r.rgba));
 else if(m.target==='WebP')verifyWebP(e,r.bytes,m,r.rgba);
 else{const j=jpegMetadata(r.bytes);if(j.width!==m.width||j.height!==m.height||j.dpi||j.icc||j.orientation!==1)fail('неверные метаданные JPEG');
  const score=scoreJPEG(r.rgba,bloodDecode(e,r.bytes,inspectJPEG(r.bytes)).pixels);if(score.psnr<30||score.max>120)fail('проверка качества JPEG');return score;
 }
 return null;
}
export async function pilotICOD(input,target,policy,options={},init,report=()=>{}){
 const m=checkICODInput(input,target,policy,options);report('Blood: ICO → '+target);
 const e=await init('icodecode'),r=nativeICOD(e,m);
 if(r.bytes.length>MAX_RESULTS||r.bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 verifyICODResult(e,m,r);
 return {bytes:r.bytes,mime:{PNG:'image/png',TIFF:'image/tiff',JPEG:'image/jpeg',WebP:'image/webp'}[target],width:m.width,height:m.height,metadata:{sourceDpi:null,outputDpi:null,iccPresent:false,iccPreserved:null,profileBytes:0,sourceDepth:8,outputDepth:8,engine:'blood-ico-decode',note:'Blood: ICO ('+(m.bits===0?'PNG':m.bits+'-битный DIB')+') → '+target+'. '+(target==='JPEG'?'JPEG 4:4:4, 90%, сжатие с потерями; прозрачный фон сведён на белый. Проверено качество.':'Проверены все '+(m.width*m.height*4).toLocaleString('ru-RU')+' исходных RGBA-значений, прозрачность и размеры.')+' Исходный файл не изменён.'}};
}
