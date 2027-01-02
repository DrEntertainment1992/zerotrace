// TIFF 6.0 unsigned lossless 16-bit strips -> native Blood PNG16.
// Independently parse source strips and compare every resulting sample.
// Reject anything not explicitly verified instead of relabelling color.
import {parsePNG,decodeRows,chunk,pngICC,dpiOf} from '../../png-depth.mjs';
import {verifyICC} from '../tiff16/core.mjs?v=0183';
import {Unzlib,zlibSync} from '../../vendor/fflate/fflate.mjs';
import {MAX_RESULTS,planSize} from '../../formats.js';
const MiB=1048576,MAX=4_000_000,SIG=Uint8Array.of(137,80,78,71,13,10,26,10);
export const PNG16_HASH='f2aa2b4289cd42a749cfe4edcd5a10f0c9de04045f19eaaac42f261abfaeb3c6';
const fail=s=>{throw Error('Blood PNG16: '+s)};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const equal=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export async function makeBloodPNG16(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==PNG16_HASH)fail('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function eligiblePNG16(file,type,target,options={},policy={}){
 return options.disableBlood!==true&&type==='TIFF'&&target==='PNG'&&file.size>0&&file.size<=24*MiB&&!options.resize&&!options.pdfIcc&&!options.dpiOverride&&policy.maxPixels>=MAX;
}
export function checkPNG16Input(bytes,policy,options={}){return checkTIFFInput(bytes,policy,options,16)}
export function checkTIFFInput(bytes,policy,options={},depth=16){
 if(![8,16].includes(depth))fail('непроверенная разрядность');
 if(bytes.length<14||bytes.length>24*MiB)fail('размер входного файла');
 const le=bytes[0]===73&&bytes[1]===73;if(!le&&!(bytes[0]===77&&bytes[1]===77))fail('формат TIFF');
 const d=view(bytes),u16=p=>d.getUint16(p,le),u32=p=>d.getUint32(p,le);
 if(u16(2)!==42)fail('BigTIFF не проверен');
 const off=u32(4);if(off<8||off+2>bytes.length)fail('IFD');
 const n=u16(off),end=off+2+12*n;if(n<9||n>64||end+4>bytes.length||u32(end)!==0)fail('требуется один IFD');
 const tags=new Map(), spans=[[0,8],[off,end+4]],allowed=new Set([256,257,258,259,262,266,270,273,274,277,278,279,282,283,284,296,305,306,315,317,33432,338,339,34675]);
 for(let i=0;i<n;i++){
  const p=off+2+i*12,t=u16(p),type=u16(p+2),count=u32(p+4),size=({1:1,2:1,3:2,4:4,5:8,7:1})[type];
  if(tags.has(t)||!allowed.has(t)||!count||!size||count*size>8*MiB)fail('непроверенный TIFF-тег '+t);
  const pos=count*size<=4?p+8:u32(p+8);if(pos<8||pos+count*size>bytes.length)fail('границы TIFF-тега');
  if(count*size>4)spans.push([pos,pos+count*size]);
  tags.set(t,{type,count,pos});
 }
 const vals=t=>{const a=tags.get(t);if(!a||![3,4].includes(a.type)||a.count>8192)fail('неверный тег '+t);return Array.from({length:a.count},(_,i)=>a.type===3?u16(a.pos+2*i):u32(a.pos+4*i))};
 const one=(t,def)=>{if(!tags.has(t)&&def!==undefined)return def;const a=vals(t);if(a.length!==1)fail('неверный тег '+t);return a[0]};
 const width=one(256),height=one(257),ch=one(277,1),photo=one(262),comp=one(259,1),predictor=one(317,1),rps=one(278,height);
 if(!width||!height||width>8192||height>8192||width*height>MAX||!rps||![1,2,3,4].includes(ch)||![1,2].includes(photo)||![1,8,32946].includes(comp)||![1,2].includes(predictor)||one(274,1)!==1||one(284,1)!==1||one(266,1)!==1)fail('непроверенная структура TIFF');
 const gray=photo===1,alpha=ch===(gray?2:4);
 if(ch!==(gray?1:3)&&!alpha)fail('число каналов');
 if(alpha?one(338)!==2:tags.has(338))fail('требуется прямая альфа');
 const bits=vals(258);if(bits.length!==ch||bits.some(x=>x!==depth))fail('требуется '+depth+' бит');
 if(tags.has(339)){const f=vals(339);if(f.length!==ch||f.some(x=>x!==1))fail('неподдерживаемый тип сэмпла')}
 const offsets=vals(273),lengths=vals(279),strips=Math.ceil(height/rps);
 if(offsets.length!==strips||lengths.length!==strips)fail('число полос');
 for(let i=0;i<strips;i++){if(offsets[i]<8||!lengths[i]||offsets[i]+lengths[i]>bytes.length)fail('границы полос');spans.push([offsets[i],offsets[i]+lengths[i]]);}
 spans.sort((a,b)=>a[0]-b[0]);for(let i=1;i<spans.length;i++)if(spans[i][0]<spans[i-1][1])fail('перекрывающиеся области TIFF');
 let dpi=null,phys=null;const unit=one(296,2);
 const rational=t=>{const a=tags.get(t);if(!a||a.type!==5||a.count!==1||!u32(a.pos)||!u32(a.pos+4))fail('неверная плотность');return u32(a.pos)/u32(a.pos+4)};
 if(tags.has(282)||tags.has(283)){
  const x=rational(282),y=rational(283);
  if(unit===1){if(Math.abs(x-y)>1e-8)fail('непроверенное соотношение пикселей')}
  else{if(![2,3].includes(unit))fail('единицы DPI');dpi={x:x*(unit===3?2.54:1),y:y*(unit===3?2.54:1)};}
 }else if(![1,2,3].includes(unit))fail('единицы DPI');
 if(dpi){const x=Math.round(dpi.x/.0254),y=Math.round(dpi.y/.0254);if(x<1||y<1||x>0xffffffff||y>0xffffffff)fail('DPI вне диапазона');phys=new Uint8Array(9);const v=view(phys);v.setUint32(0,x);v.setUint32(4,y);phys[8]=1}
 const ic=tags.get(34675),icc=ic?bytes.subarray(ic.pos,ic.pos+ic.count):null;
 if(icc&&(ic.type!==7||gray))fail('непроверенный ICC');verifyICC(icc);
 planSize({width,height},{},policy);
 const retained=Number.isFinite(options.remaining)?Math.max(0,MAX_RESULTS-options.remaining):0;
 if(Math.max(28,5*2*ch)*width*height+bytes.length+3*(icc?.length||0)+32*MiB+retained>policy.budget)fail('лимит памяти');
 return {bytes,width,height,ch,depth,gray,alpha,color:gray?(alpha?4:0):(alpha?6:2),le,comp,predictor,rps,offsets,lengths,icc,dpi,phys};
}
export function strip(m,i){
 const nrows=Math.min(m.rps,m.height-i*m.rps),count=nrows*m.width*m.ch*(m.depth/8),src=m.bytes.subarray(m.offsets[i],m.offsets[i]+m.lengths[i]);
 if(m.comp===1){if(src.length!==count)fail('длина несжатой полосы');return src}
 const out=new Uint8Array(count);let p=0,ended=false;
 const z=new Unzlib((data,final)=>{if(p+data.length>count)fail('превышение длины полосы');out.set(data,p);p+=data.length;ended=ended||final});
 for(let j=0;j<src.length;j+=4096)z.push(src.subarray(j,Math.min(src.length,j+4096)),j+4096>=src.length);
 if(!ended||p!==count)fail('неполная полоса');return out;
}
export function attachMetadata(raw,m){
 const p=parsePNG(raw);if(p.list.some(x=>!['IHDR','IDAT','IEND'].includes(x.type)))fail('неожиданные блоки native PNG');
 const parts=[SIG,p.list[0].raw];
 if(m.icc){const prefix=new TextEncoder().encode('Original ICC\0\0'),compressed=zlibSync(m.icc),payload=new Uint8Array(prefix.length+compressed.length);payload.set(prefix);payload.set(compressed,prefix.length);parts.push(chunk('iCCP',payload));}
 if(m.phys)parts.push(chunk('pHYs',m.phys));parts.push(...p.list.slice(1).map(x=>x.raw));
 const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let at=0;for(const x of parts){out.set(x,at);at+=x.length}return out;
}
export function verifyPNG16(bytes,m){
 const p=parsePNG(bytes),dpi=dpiOf(p),icc=pngICC(p);
 if(p.width!==m.width||p.height!==m.height||p.depth!==16||p.color!==m.color||p.interlace!==0)fail('изменена геометрия PNG');
 if(!equal(icc,m.icc)||(!dpi!==!m.dpi)||dpi&&(Math.abs(dpi.x-m.dpi.x)>.01271||Math.abs(dpi.y-m.dpi.y)>.01271))fail('изменены DPI или ICC');
 const rows=decodeRows(p),rowSamples=m.width*m.ch,rv=view(rows.raw),prev=new Uint16Array(m.ch);
 for(let i=0;i<m.offsets.length;i++){
  const a=strip(m,i),v=view(a),y0=i*m.rps,nrows=Math.min(m.rps,m.height-y0);
  for(let y=0;y<nrows;y++){prev.fill(0);for(let x=0;x<rowSamples;x++){
   let sample=v.getUint16(2*(y*rowSamples+x),m.le),k=x%m.ch;
   if(m.predictor===2){sample=(sample+prev[k])&65535;prev[k]=sample}
   if(sample!==rv.getUint16((y+y0)*rows.stride+1+2*x))fail('изменён 16-битный сэмпл');
  }}
 }
 return {dpi,icc,samples:m.width*m.height*m.ch};
}
export function nativePNG16(e,bytes,m){
 const cap=Math.min(40*MiB,Math.ceil(m.width*m.height*m.ch*2*1.03)+MiB);
 const p=e.blood_alloc(bytes.length,16)>>>0;if(!p)fail('недостаточно памяти');
 let q=0;try{
  q=e.blood_alloc(cap,16)>>>0;if(!q||p+bytes.length>e.memory.buffer.byteLength||q+cap>e.memory.buffer.byteLength)fail('недостаточно памяти');
  new Uint8Array(e.memory.buffer,p,bytes.length).set(bytes);
  const n=e.tiff16_to_png(p,bytes.length,m.width,m.height,m.ch,q,cap);if(n<=0||n>cap)fail('кодирование '+n);
  return attachMetadata(new Uint8Array(e.memory.buffer,q,n),m);
 }finally{if(q)e.blood_free(q,cap);e.blood_free(p,bytes.length)}
}
export async function pilotPNG16(bytes,policy,options={},init,report=()=>{}){
 const m=checkPNG16Input(bytes,policy,options);report('Blood: PNG 16 бит без потери точности');
 const result=nativePNG16(await init('png16'),bytes,m);
 if(result.length>MAX_RESULTS||result.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))fail('лимит результата');
 const v=verifyPNG16(result,m);
 return {bytes:result,mime:'image/png',width:m.width,height:m.height,metadata:{sourceDpi:round(m.dpi),outputDpi:round(v.dpi),iccPresent:!!m.icc,iccPreserved:m.icc?true:null,profileBytes:m.icc?.length||0,sourceDepth:16,outputDepth:16,engine:'blood-png16',note:'Blood: PNG 16 бит без потерь. Проверены все '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, DPI и ICC. DPI округлён только до точности формата pHYs. Исходный файл не изменён.'}};
}
