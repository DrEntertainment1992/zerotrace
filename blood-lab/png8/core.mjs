// Native BMP / TIFF8 -> PNG. Only independently verified layouts are used.
import {checkTIFFInput,strip,attachMetadata} from '../png16/core.mjs?v=0185';
import {parsePNG,decodeRows,pngICC,dpiOf} from '../../png-depth.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000;
const fail=s=>{throw Error('Blood PNG8: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const equal=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export const PNG8_HASH='dc8cb0f200607cae6e3bdb2ce18a40a9531c6f208279e5c21dded2a7e203a0cd';
export async function makeBloodPNG8(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==PNG8_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligiblePNG8(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&['BMP','TIFF'].includes(type)&&target==='PNG'&&file.size>0&&file.size<=24*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkBMPInput(bytes,policy,options={}){
 if(bytes.length<54||bytes.length>24*MiB||bytes[0]!==66||bytes[1]!==77)fail('формат BMP');
 const d=view(bytes),u16=p=>d.getUint16(p,true),u32=p=>d.getUint32(p,true),i32=p=>d.getInt32(p,true);
 const width=i32(18),signedHeight=i32(22),height=Math.abs(signedHeight),bits=u16(28),off=u32(10),declared=u32(34),used=u32(46);
 // BITMAPINFOHEADER only. V4/V5 may declare color profiles or alpha;
 // 16/32-bit masks and RLE require dedicated verification.
 if(u32(2)!==bytes.length||u32(6)!==0||u32(14)!==40||u16(26)!==1||u32(30)!==0||width<1||height<1||width>8192||height>8192||width*height>MAX||![1,4,8,24].includes(bits))fail('непроверенная структура BMP');
 const palette=bits<24?(used||2**bits):0;
 if(bits===24&&used||palette>2**bits||u32(50)>palette||off!==54+palette*4)fail('палитра BMP');
 for(let i=0;i<palette;i++)if(bytes[54+i*4+3]!==0)fail('непроверенная альфа палитры');
 const stride=Math.ceil(width*bits/32)*4,raw=stride*height;
 if(off+raw!==bytes.length||declared&&declared!==raw)fail('размер строк BMP');
 let dpi=null,phys=null;const x=i32(38),y=i32(42);
 if(x<0||y<0||(!x!==!y))fail('неоднозначный DPI');
 if(x&&y){dpi={x:x*.0254,y:y*.0254};phys=new Uint8Array(9);const v=view(phys);v.setUint32(0,x);v.setUint32(4,y);phys[8]=1}
 planSize({width,height},{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(28*width*height+bytes.length+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {bytes,width,height,depth:8,ch:3,color:2,dpi,phys,icc:null,off,stride,top:signedHeight<0,bits,palette};
}
export function checkPNG8Input(bytes,type,policy,options={}){
 if(type==='BMP')return {...checkBMPInput(bytes,policy,options),type};
 if(type==='TIFF')return {...checkTIFFInput(bytes,policy,options,8),type};
 fail('неподдерживаемый тип');
}
export function verifyPNG8(bytes,m){
 const p=parsePNG(bytes),dpi=dpiOf(p),icc=pngICC(p);
 if(p.width!==m.width||p.height!==m.height||p.depth!==8||p.color!==m.color||p.interlace!==0)fail('изменена геометрия PNG');
 if(!equal(icc,m.icc)||(!dpi!==!m.dpi)||dpi&&(Math.abs(dpi.x-m.dpi.x)>.01271||Math.abs(dpi.y-m.dpi.y)>.01271))fail('изменены DPI или ICC');
 const rows=decodeRows(p),rowSamples=m.width*m.ch;
 if(m.type==='BMP'){
  for(let y=0;y<m.height;y++){const start=m.off+(m.top?y:m.height-1-y)*m.stride,base=y*rows.stride+1;
   for(let x=0;x<m.width;x++){
    let i;
    if(m.bits===24)i=start+3*x;
    else{const index=m.bits===8?m.bytes[start+x]:m.bits===4?(m.bytes[start+(x>>1)]>>(x%2===0?4:0))&15:(m.bytes[start+(x>>3)]>>(7-(x%8)))&1;
     if(index>=m.palette)fail('индекс вне палитры');i=54+4*index}
    if(rows.raw[base+3*x]!==m.bytes[i+2]||rows.raw[base+3*x+1]!==m.bytes[i+1]||rows.raw[base+3*x+2]!==m.bytes[i])fail('изменён пиксель BMP');
   }
  }
 }else{
  const prev=new Uint8Array(m.ch);
  for(let i=0;i<m.offsets.length;i++){
   const a=strip(m,i),y0=i*m.rps,nrows=Math.min(m.rps,m.height-y0);
   for(let y=0;y<nrows;y++){prev.fill(0);for(let x=0;x<rowSamples;x++){
    let v=a[y*rowSamples+x],k=x%m.ch;
    if(m.predictor===2){v=(v+prev[k])&255;prev[k]=v}
    if(v!==rows.raw[(y+y0)*rows.stride+1+x])fail('изменён сэмпл TIFF');
   }}
  }
 }
 return {icc,dpi,samples:m.width*m.height*m.ch};
}
export function nativePNG8(e,input,m){
 const cap=Math.min(24*MiB,Math.ceil(m.width*m.height*m.ch*1.04)+MiB);
 const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let q=0;try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||p+input.length>e.memory.buffer.byteLength||q+cap>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,input.length).set(input);
  const n=e.raster8_to_png(p,input.length,m.width,m.height,m.ch,m.type==='BMP'?1:2,q,cap);if(n<=0||n>cap)fail('кодирование '+n);
  return attachMetadata(new Uint8Array(e.memory.buffer,q,n),m);
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
}
export async function pilotPNG8(bytes,type,policy,options={},init,report=()=>{},parsed=null){
 const m=parsed||checkPNG8Input(bytes,type,policy,options);report('Blood: '+type+' → PNG без потери точности');
 const result=nativePNG8(await init('png8'),bytes,m);
 if(result.length>MAX_RESULTS||result.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 const v=verifyPNG8(result,m);
 return {bytes:result,mime:'image/png',width:m.width,height:m.height,metadata:{sourceDpi:round(m.dpi),outputDpi:round(v.dpi),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine:'blood-png8',note:'Blood: '+type+' → PNG 8 бит без потерь. Проверены '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, DPI и ICC. Исходный файл не изменён.'}};
}
