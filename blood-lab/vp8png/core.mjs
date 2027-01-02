// Strict still lossy WebP (VP8) -> lossless PNG of the decoded samples.
// Animation, EXIF/XMP, scaling and other unknown flags remain on old path.
import {attachMetadata} from '../png16/core.mjs?v=0185';
import {verifyICC} from '../tiff16/core.mjs?v=0189';
import {verifyStillPNG} from '../still/core.mjs?v=0186';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood WebP VP8: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const ascii=(a,p,n)=>String.fromCharCode(...a.subarray(p,p+n));
export const VP8_HASH='037be41454216ae006a5ed7a71a076b4217e97be91315c1f469e15008856cdae';
export async function makeBloodVP8(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==VP8_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function checkVP8(bytes,policy,options={}){
 if(bytes.length<30||bytes.length>8*MiB||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,4)!=='WEBP')fail('неверный WebP');
 const d=view(bytes);if(d.getUint32(4,true)!==bytes.length-8)fail('размер RIFF');
 let pos=12,extended=null,icc=null,vp8=null,alpha=null,count=0;
 while(pos+8<=bytes.length){
  const tag=ascii(bytes,pos,4),len=d.getUint32(pos+4,true),start=pos+8,end=start+len,pad=end+(len%2);
  if(++count>4||pad>bytes.length||len%2&&bytes[end]!==0||vp8)fail('структура WebP');
  if(tag==='VP8X'){
   if(pos!==12||len!==10)fail('VP8X');
   const flags=bytes[start];if(flags&~0x30||bytes[start+1]||bytes[start+2]||bytes[start+3])fail('анимация или непроверенные метаданные WebP');
   const u24=p=>bytes[p]+256*bytes[p+1]+65536*bytes[p+2];extended={flags,w:u24(start+4)+1,h:u24(start+7)+1};
  }else if(tag==='ICCP'){
   if(!extended||icc||alpha||!(extended.flags&32)||len>8*MiB)fail('ICC WebP');
   icc=bytes.subarray(start,end);verifyICC(icc);
  }else if(tag==='ALPH'){
   if(!extended||alpha||!(extended.flags&16)||len<2)fail('альфа WebP');
   const flag=bytes[start],compression=flag&3,pre=(flag>>4)&3;
   if(flag&0xc0||compression>1||pre>1)fail('непроверенная альфа WebP');
   alpha={compression,length:len-1};
  }else if(tag==='VP8 '){
   if(len<10)fail('неполный VP8');
   const flag=bytes[start]|bytes[start+1]<<8|bytes[start+2]<<16,sw=d.getUint16(start+6,true),sh=d.getUint16(start+8,true);
   if(flag&1||((flag>>1)&7)>3||!(flag&16)||(flag>>>5)>len-10||bytes[start+3]!==0x9d||bytes[start+4]!==1||bytes[start+5]!==0x2a||sw>>>14||sh>>>14)fail('непроверенный заголовок VP8');
   vp8={w:sw&16383,h:sh&16383};
  }else fail('анимация, VP8L или непроверенный метаданный блок');
  pos=pad;
 }
 if(pos!==bytes.length||!vp8||extended&&(extended.w!==vp8.w||extended.h!==vp8.h||!!(extended.flags&32)!==!!icc||!!(extended.flags&16)!==!!alpha))fail('несогласованный WebP');
 const {w,h}=vp8;if(!w||!h||w*h>MAX||w>8192||h>8192)fail('размер WebP');
 if(alpha&&alpha.compression===0&&alpha.length!==w*h)fail('размер альфы WebP');
 const m={type:'WebP',width:w,height:h,ch:alpha?4:3,color:alpha?6:2,icc,dpi:null,phys:null};
 planSize(m,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(30*w*h+bytes.length+3*(icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return m;
}
export function nativeVP8(e,input,m){
 const raw=m.width*m.height*4,cap=Math.min(24*MiB,Math.ceil(raw*1.04)+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let q=0,r=0;try{
  q=e.blood_alloc(cap,16)>>>0;r=e.blood_alloc(raw,16)>>>0;
  if(!q||!r||Math.max(p+input.length,q+cap,r+raw)>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const n=e.still_to_png(p,input.length,m.width,m.height,m.ch,3,r,raw,q,cap);if(n<=0||n>cap)fail('кодирование '+n);
  const bytes=attachMetadata(new Uint8Array(e.memory.buffer,q,n),m);
  const checked=verifyStillPNG(bytes,m,new Uint8Array(e.memory.buffer,r,raw));return {bytes,checked};
 }finally{if(r)e.blood_free(r,raw);if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
}
export async function pilotVP8(input,policy,options={},init,report=()=>{},parsed=null){
 const m=parsed||checkVP8(input,policy,options);report('Blood: WebP VP8 → PNG');
 const {bytes,checked}=nativeVP8(await init('vp8png'),input,m);
 if(bytes.length>MAX_RESULTS||bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 return {bytes,mime:'image/png',width:m.width,height:m.height,metadata:{sourceDpi:null,outputDpi:null,iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-vp8',note:'Blood: WebP VP8 → PNG без дополнительного сжатия с потерями. Проверены '+checked.samples.toLocaleString('ru-RU')+' декодированных цветовых сэмплов, альфа и ICC. Исходный WebP не изменён.'}};
}
