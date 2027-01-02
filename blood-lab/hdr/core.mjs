// Native Blood decoding and HDR/cICP tonemapping. JS validates color
// signalling and packages the same explicitly consented 8-bit output.
import {parsePNG,inspect16,pngICC,dpiOf} from '../../png-depth.mjs';
import {assembleSDRPNG} from '../../jpeg16.mjs?v=0184';
import {standardSRGB} from '../../srgb-reference.js';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
export const HDR_HASH='9bc3fc68dd86fdb81dfdc49fd47cf09e10c1ba6a2b713d6d7ddf0dd00eb17c5a';
const fail=s=>{throw Error('Blood HDR: '+s)};
export async function makeBloodHDR(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==HDR_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export async function loadBloodHDR(){
 const r=await fetch(new URL('./hdr.wasm?v=0184',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!r.ok)fail('WASM недоступен');return makeBloodHDR(await r.arrayBuffer());
}
export function checkBloodHDR(input,policy,options={}){
 if(input.length>8*MiB)fail('размер входного файла');
 const p=parsePNG(input),c=inspect16(p,true),ch=p.color===6?4:p.color===2?3:0;
 if(!c.cicp||!ch||c.transparent)fail('требуется проверенный cICP RGB/RGBA без tRNS');
 const accepted=new Set(['IHDR','IDAT','IEND','iCCP','sRGB','gAMA','cHRM','pHYs','eXIf','tEXt','iTXt','zTXt','tIME','bKGD','sBIT','cICP','mDCv','cLLi']);
 const seen=new Set();let idat=false,after=false,total=8;
 for(const a of p.list){
  total+=a.raw.length;if(!accepted.has(a.type))fail('непроверенный блок '+a.type);
  if(a.type==='IDAT'){if(after)fail('непоследовательный IDAT');idat=true;continue;}
  if(idat)after=true;
  if(!['tEXt','iTXt','zTXt'].includes(a.type)){if(seen.has(a.type))fail('повтор блока '+a.type);seen.add(a.type)}
  if(idat&&!['IEND','tEXt','iTXt','zTXt','tIME'].includes(a.type))fail('метаданные после IDAT');
 }
 if(!idat||total!==input.length||p.list.at(-1)?.type!=='IEND'||p.list.at(-1)?.data.length!==0)fail('структура PNG');
 const sb=p.list.find(x=>x.type==='sBIT');if(sb&&(sb.data.length!==ch||sb.data.some(x=>x!==16)))fail('непроверенная значащая разрядность');
 planSize(p,options,policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(Math.max(28,7*ch)*p.width*p.height+input.length+3*(c.profile?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {p,c,ch};
}
export function nativeHDRRows(e,input,m){
 const {width:w,height:h}=m.p,ch=m.ch,n=(1+w*ch)*h;
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let q=0;try{
  q=e.blood_alloc(n,16)>>>0;if(!q||p+input.length>e.memory.buffer.byteLength||q+n>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const rc=e.hdr_to_rows(p,input.length,w,h,ch,m.c.cicp.primaries,m.c.cicp.transfer,q,n);if(rc!==0)fail('декодирование '+rc);
  return new Uint8Array(e.memory.buffer,q,n).slice();
 }finally{if(q)e.blood_free(q,n);e.blood_free(p,input.length)}
}
export async function prepareBloodHDR(input,policy,options={},init=loadBloodHDR){
 const m=checkBloodHDR(input,policy,options),rows=nativeHDRRows(await init('hdr'),input,m);
 const stride=1+m.p.width*m.ch;for(let i=0;i<rows.length;i+=stride)if(rows[i]!==0)fail('неверная строка');
 const r=assembleSDRPNG(m.p,m.c,rows,m.ch===4);r.engine='blood-hdr';
 // Verify the exact color tag and physical metadata. Validate also the
 // actual PNG dimensions and its 8-bit layout before using the old encoders.
 const p=parsePNG(r.bytes),icc=pngICC(p),srgb=standardSRGB(),dpi=dpiOf(p);
 if(p.width!==m.p.width||p.height!==m.p.height||p.depth!==8||p.color!==m.p.color||!icc||icc.length!==srgb.length||icc.some((v,i)=>v!==srgb[i])||(!dpi!==!m.c.dpi)||dpi&&(Math.abs(dpi.x-m.c.dpi.x)>.0001||Math.abs(dpi.y-m.c.dpi.y)>.0001))fail('неверные метаданные SDR');
 return r;
}
