// Strict still GIF and VP8L WebP -> PNG. No animation truncation enters
// this route; animated or ambiguous input stays on the existing path.
import {attachMetadata} from '../png16/core.mjs?v=0185';
import {verifyICC} from '../tiff16/core.mjs?v=0183';
import {parsePNG,decodeRows,pngICC,dpiOf} from '../../png-depth.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood GIF/WebP: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const ascii=(a,p,n)=>String.fromCharCode(...a.subarray(p,p+n));
const equal=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
export const STILL_HASH='d060c82e899032ee1117d7e247a48f61fc90895bc6f00ac2545e6ddea5047193';
export async function makeBloodStill(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==STILL_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligibleStill(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['GIF','WebP'].includes(type)&&target==='PNG'&&file.size>0&&file.size<=8*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkGIF(bytes){
 if(bytes.length<14||!['GIF87a','GIF89a'].includes(ascii(bytes,0,6)))fail('неверный GIF');
 const d=view(bytes),w=d.getUint16(6,true),h=d.getUint16(8,true),flag=bytes[10],aspect=bytes[12];
 if(!w||!h||w*h>MAX||w>8192||h>8192||![0,49].includes(aspect))fail('размер или пропорции GIF');
 let pos=13,global=null,palette=null,transparent=-1,gce=false,frame=false,interlace=false,compressed=null,min=0,ended=false,blocks=0;
 function need(n){if(n<0||pos+n>bytes.length)fail('обрезан GIF')}
 function colorTable(n){need(n*3);let a=bytes.subarray(pos,pos+n*3);pos+=n*3;return a}
 function subblocks(keep){const parts=[];let total=0;while(true){need(1);const n=bytes[pos++];if(!n)break;if(++blocks>65536)fail('слишком много блоков GIF');need(n);if(keep)parts.push(bytes.subarray(pos,pos+n));total+=n;pos+=n;}if(!keep)return null;const out=new Uint8Array(total);let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}
 if(flag&128)global=colorTable(2**((flag&7)+1));
 while(pos<bytes.length){
  need(1);const code=bytes[pos++];
  if(code===0x3b){ended=true;break}
  if(code===0x21){need(1);const label=bytes[pos++];
   if(label===0xf9){if(gce||frame)fail('неоднозначный управляющий блок GIF');need(6);if(bytes[pos]!==4||bytes[pos+5]!==0||(bytes[pos+1]&0xe2)!==0||((bytes[pos+1]>>2)&7)>3)fail('непроверенный управляющий блок');transparent=bytes[pos+1]&1?bytes[pos+4]:-1;gce=true;pos+=6;}
   else if(label===0xfe)subblocks(false);
   else fail('анимация или непроверенный блок GIF');
   continue;
  }
  if(code!==0x2c||frame)fail('многокадровый или непроверенный GIF');
  need(9);const x=d.getUint16(pos,true),y=d.getUint16(pos+2,true),fw=d.getUint16(pos+4,true),fh=d.getUint16(pos+6,true),f=bytes[pos+8];pos+=9;
  if(x||y||fw!==w||fh!==h||f&0x18)fail('непроверенная область изображения GIF');
  interlace=!!(f&64);palette=f&128?colorTable(2**((f&7)+1)):global;
  if(!palette||transparent>=palette.length/3)fail('неверная палитра GIF');
  need(1);min=bytes[pos++];if(min<2||min>8)fail('размер кода LZW');compressed=subblocks(true);frame=true;
 }
 if(!ended||!frame||pos!==bytes.length||!compressed?.length)fail('неполный GIF');
 return {type:'GIF',width:w,height:h,ch:transparent>=0?4:3,color:transparent>=0?6:2,icc:null,dpi:null,phys:null,transparent,palette,interlace,compressed,min};
}
// Independent bounded GIF LZW stream decoder (not the Blood decoder).
export function gifIndices(m){
 const {compressed:b,min}=m,expected=m.width*m.height,clear=1<<min,end=clear+1;
 const prefix=new Uint16Array(4096),suffix=new Uint8Array(4096),stack=new Uint8Array(4097),out=new Uint8Array(expected);
 let bits=0,at=0,acc=0,width=min+1,next=end+1,old=-1,first=0,pos=0,started=false,ended=false;
 const read=()=>{while(bits<width){if(at>=b.length)fail('неполный LZW');acc|=b[at++]<<bits;bits+=8}const v=acc&((1<<width)-1);acc>>>=width;bits-=width;return v};
 while(!ended){
  let code=read();
  if(code===clear){width=min+1;next=end+1;old=-1;started=true;continue}
  if(!started)fail('LZW без clear');
  if(code===end){ended=true;break}
  if(code>next||code===next&&old<0||old<0&&code>=clear)fail('код LZW вне словаря');
  const current=code;let n=0;
  if(code===next){stack[n++]=first;code=old}
  while(code>=clear){if(code<=end||code>=next||n>=4096)fail('повреждён словарь LZW');stack[n++]=suffix[code];code=prefix[code]}
  first=code;stack[n++]=first;
  if(pos+n>expected)fail('LZW превышает число пикселей');
  while(n)out[pos++]=stack[--n];
  if(old>=0&&next<4096){prefix[next]=old;suffix[next]=first;next++;if(next===(1<<width)&&width<12)width++}
  old=current;
 }
 if(!ended||pos!==expected)fail('неверное число пикселей GIF');
 return out;
}
export function checkWebP(bytes){
 if(bytes.length<26||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,4)!=='WEBP')fail('неверный WebP');
 const d=view(bytes);if(d.getUint32(4,true)!==bytes.length-8)fail('размер RIFF');
 let pos=12,extended=null,icc=null,vp8l=null,count=0;
 while(pos+8<=bytes.length){const tag=ascii(bytes,pos,4),len=d.getUint32(pos+4,true),start=pos+8,end=start+len,pad=end+(len%2);
  if(++count>3||pad>bytes.length||len%2&&bytes[end]!==0)fail('структура WebP');
  if(tag==='VP8X'){if(pos!==12||len!==10)fail('VP8X');const flags=bytes[start];if(flags&~0x30||bytes[start+1]||bytes[start+2]||bytes[start+3])fail('анимация или непроверенные метаданные WebP');
   const u24=p=>bytes[p]+256*bytes[p+1]+65536*bytes[p+2];extended={flags,w:u24(start+4)+1,h:u24(start+7)+1};
  }else if(tag==='ICCP'){if(!extended||icc||vp8l||!(extended.flags&32)||len>8*MiB)fail('ICC WebP');icc=bytes.subarray(start,end);verifyICC(icc);}
  else if(tag==='VP8L'){if(vp8l||len<5||bytes[start]!==0x2f)fail('VP8L');const v=d.getUint32(start+1,true);if(v>>>29)fail('версия VP8L');vp8l={w:(v&16383)+1,h:((v>>>14)&16383)+1,alpha:!!(v&(1<<28))};}
  else fail('анимация, lossy или непроверенный WebP');
  pos=pad;
 }
 if(pos!==bytes.length||!vp8l||extended&&(extended.w!==vp8l.w||extended.h!==vp8l.h||!!(extended.flags&32)!==!!icc||!!(extended.flags&16)!==vp8l.alpha))fail('несогласованный WebP');
 const {w,h,alpha}=vp8l;if(w*h>MAX||w>8192||h>8192)fail('размер WebP');
 return {type:'WebP',width:w,height:h,ch:alpha?4:3,color:alpha?6:2,icc,dpi:null,phys:null};
}
export function checkStillInput(bytes,type,policy,options={}){
 if(bytes.length>8*MiB)fail('размер файла');
 const m=type==='GIF'?checkGIF(bytes):type==='WebP'?checkWebP(bytes):fail('формат');
 planSize(m,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(30*m.width*m.height+bytes.length+3*(m.icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return m;
}
export function verifyStillPNG(bytes,m,decoded){
 const p=parsePNG(bytes),icc=pngICC(p),dpi=dpiOf(p);
 if(p.width!==m.width||p.height!==m.height||p.depth!==8||p.color!==m.color||p.interlace!==0||dpi||!equal(icc,m.icc))fail('изменена геометрия, DPI или ICC');
 const rows=decodeRows(p),w=m.width,h=m.height,ch=m.ch;
 if(decoded.length!==w*h*4)fail('неверный растр');
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,j=y*rows.stride+1+x*ch;
  for(let k=0;k<ch;k++)if(decoded[i+k]!==rows.raw[j+k])fail('изменён сэмпл PNG');
  if(ch===3&&decoded[i+3]!==255)fail('неожиданная прозрачность');
 }
 if(m.type==='GIF'){
  const indices=gifIndices(m),order=[];
  if(m.interlace){for(const [start,step] of [[0,8],[4,8],[2,4],[1,2]])for(let y=start;y<h;y+=step)order.push(y)}
  else for(let y=0;y<h;y++)order.push(y);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const index=indices[y*w+x],a=(order[y]*w+x)*4,c=index*3;
   if(c+2>=m.palette.length||decoded[a]!==m.palette[c]||decoded[a+1]!==m.palette[c+1]||decoded[a+2]!==m.palette[c+2]||decoded[a+3]!==(m.transparent===index?0:255))fail('GIF: изменён цвет или альфа');
  }
 }
 return {icc,samples:w*h*ch};
}
export function nativeStill(e,input,m){
 const raw=m.width*m.height*4,cap=Math.min(24*MiB,Math.ceil(raw*1.04)+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let q=0,r=0;try{
  q=e.blood_alloc(cap,16)>>>0;r=e.blood_alloc(raw,16)>>>0;
  if(!q||!r||Math.max(p+input.length,q+cap,r+raw)>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const n=e.still_to_png(p,input.length,m.width,m.height,m.ch,m.type==='GIF'?1:2,r,raw,q,cap);if(n<=0||n>cap)fail('кодирование '+n);
  const bytes=attachMetadata(new Uint8Array(e.memory.buffer,q,n),m);
  const checked=verifyStillPNG(bytes,m,new Uint8Array(e.memory.buffer,r,raw));return {bytes,checked};
 }finally{if(r)e.blood_free(r,raw);if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
}
export async function pilotStill(input,type,policy,options={},init,report=()=>{}){
 const m=checkStillInput(input,type,policy,options);report('Blood: '+type+' → PNG');
 const {bytes,checked}=nativeStill(await init('still'),input,m);
 if(bytes.length>MAX_RESULTS||bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 return {bytes,mime:'image/png',width:m.width,height:m.height,metadata:{sourceDpi:null,outputDpi:null,iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-still',note:'Blood: '+type+' → PNG 8 бит, один кадр. '+(type==='GIF'?'Исходная палитра и прозрачность проверены. ':'WebP lossless; растр и ICC проверены. ')+'Проверены '+checked.samples.toLocaleString('ru-RU')+' цветовых сэмплов. Исходный файл не изменён.'}};
}
