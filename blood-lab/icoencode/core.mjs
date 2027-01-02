// Native raster decode → alpha-aware Lanczos resize → centered PNG-in-ICO.
// No physical DPI or ICC may be discarded, no new settings are exposed.
import {checkWebPEncode,verifySourceRGBA} from '../webpencode/core.mjs?v=0197';
import {checkStillInput} from '../still/core.mjs?v=0186';
import {checkVP8} from '../vp8png/core.mjs?v=0191';
import {parsePNG,decodeRows,pngICC,dpiOf} from '../../png-depth.mjs';
import {orientXY} from '../jpeg/png-convert.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000,types=['PNG','JPEG','GIF','BMP','TIFF','WebP'];
const maxBytes=type=>['BMP','TIFF'].includes(type)?24*MiB:8*MiB;
const fail=s=>{throw Error('Blood ICO: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
export const ICO_HASH='2fb93e1229c0a4530ece4461e42ba00c4fe9b6cd6c99ea89416f53a365bee814';
export async function makeBloodICO(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==ICO_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
const iconSize=o=>Number(o.icon)||256;
export function eligibleICO(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&types.includes(type)&&target==='ICO'&&file.size>0&&file.size<=maxBytes(type)&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&[32,64,128,256].includes(iconSize(options))&&policy.maxPixels>=MAX;
}
export function checkICOInput(input,type,policy,options={}){
 const size=iconSize(options);
 if(!types.includes(type)||input.length>maxBytes(type)||options.resize||options.pdfIcc||options.dpiOverride||![32,64,128,256].includes(size))fail('режим или размер');
 let m;
 if(type==='WebP'){
  try{m={...checkStillInput(input,type,policy,options),kind:6,orientation:1}}
  catch{m={...checkVP8(input,policy,options),kind:7,orientation:1}}
  m.ow=m.width;m.oh=m.height;
 }else m=checkWebPEncode(input,type,policy,{...options,quality:1});
 if(m.icc||m.dpi)fail('ICO не гарантирует сохранение ICC/DPI');
 const scale=size/Math.max(m.ow,m.oh),rw=Math.max(1,Math.round(m.ow*scale)),rh=Math.max(1,Math.round(m.oh*scale));
 planSize(m,{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(40*m.width*m.height+input.length+8*size*size+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {...m,size,rw,rh,x:Math.floor((size-rw)/2),y:Math.floor((size-rh)/2)};
}
export function verifyIcon(bytes,m,square,source){
 if(bytes.length<79||square.length!==m.size*m.size*4)fail('размер ICO');
 const d=view(bytes),side=m.size===256?0:m.size;
 if(d.getUint16(0,true)!==0||d.getUint16(2,true)!==1||d.getUint16(4,true)!==1||bytes[6]!==side||bytes[7]!==side||bytes[8]||bytes[9]||d.getUint16(10,true)!==1||d.getUint16(12,true)!==32||d.getUint32(14,true)!==bytes.length-22||d.getUint32(18,true)!==22)fail('структура ICO');
 const p=parsePNG(bytes.subarray(22)),n=p.list.reduce((a,c)=>a+c.raw.length,8);
 if(n!==bytes.length-22||p.width!==m.size||p.height!==m.size||p.depth!==8||![2,6].includes(p.color)||p.interlace||pngICC(p)||dpiOf(p)||p.list.some(c=>!['IHDR','IDAT','IEND'].includes(c.type)))fail('изменена геометрия, цвет или PNG внутри ICO');
 const {raw,stride,ch}=decodeRows(p);
 for(let y=0;y<m.size;y++)for(let x=0;x<m.size;x++){
  const i=y*stride+1+x*ch,j=4*(y*m.size+x);
  if(raw[i]!==square[j]||raw[i+1]!==square[j+1]||raw[i+2]!==square[j+2]||(ch===4?raw[i+3]:255)!==square[j+3])fail('изменён пиксель PNG');
  if(x<m.x||x>=m.x+m.rw||y<m.y||y>=m.y+m.rh){
   if(square[j]||square[j+1]||square[j+2]||square[j+3])fail('поле иконки не прозрачно');
  }else if(m.rw===m.ow&&m.rh===m.oh){
   const [sx,sy]=orientXY(x-m.x,y-m.y,m.width,m.height,m.orientation),k=(sy*m.width+sx)*4;
   for(let c=0;c<4;c++)if(square[j+c]!==source[k+c])fail('изменён пиксель без масштабирования');
  }
 }
 return m.size*m.size*4;
}
export function nativeICO(e,input,m,inspect=false){
 const n=m.width*m.height*4,s=m.size*m.size*4,cap=s+65536;
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let d=0,q=0,r=0;
 try{
  d=e.blood_alloc(n,16)>>>0;r=e.blood_alloc(s,16)>>>0;q=e.blood_alloc(cap,16)>>>0;
  if(!d||!r||!q||Math.max(p+input.length,d+n,r+s,q+cap)>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const len=e.raster_to_ico(p,input.length,m.width,m.height,m.kind,m.orientation,m.size,m.rw,m.rh,d,n,r,s,q,cap);if(len<=0||len>cap)fail('кодирование '+len);
  const source=new Uint8Array(e.memory.buffer,d,n),square=new Uint8Array(e.memory.buffer,r,s),bytes=new Uint8Array(e.memory.buffer,q,len).slice();
  if(m.type==='WebP'){if(m.ch===3)for(let i=3;i<source.length;i+=4)if(source[i]!==255)fail('неожиданная альфа WebP')}
  else verifySourceRGBA(m,source);
  const count=verifyIcon(bytes,m,square,source);
  return inspect?{bytes,count,source:source.slice(),square:square.slice()}:{bytes,count};
 }finally{if(q)e.blood_free(q,cap);if(r)e.blood_free(r,s);if(d)e.blood_free(d,n);e.blood_free(p,input.length)}
}
export async function pilotICO(input,type,policy,options={},init,report=()=>{}){
 const m=checkICOInput(input,type,policy,options);report('Blood: '+type+' → ICO (Lanczos)');
 const r=nativeICO(await init('icoencode'),input,m);
 if(r.bytes.length>MAX_RESULTS||r.bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 return {bytes:r.bytes,mime:'image/x-icon',width:m.size,height:m.size,metadata:{sourceDpi:null,outputDpi:null,iccPresent:false,iccPreserved:null,profileBytes:0,sourceDepth:8,outputDepth:8,engine:'blood-ico',note:'Blood: '+type+' → ICO '+m.size+'×'+m.size+'. '+(m.rw===m.ow&&m.rh===m.oh?'Исходные пиксели сохранены.':'Масштабирование Lanczos с учётом прозрачности.')+' Пропорции сохранены, поля прозрачные, проверены '+r.count.toLocaleString('ru-RU')+' RGBA-значений PNG внутри ICO. Исходный файл не изменён.'}};
}
