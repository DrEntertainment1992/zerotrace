// PDF is a mixed-color page description, not a single raster. Inspect declared
// ICC streams before rendering and attach only a profile compatible with the
// actual sRGB canvas pixels. Never relabel a wide-gamut or CMYK profile as sRGB.
import {PDFDocument,PDFArray,PDFDict,PDFName,PDFRawStream} from './vendor/pdf-lib/pdf-lib.mjs';
import {standardSRGB} from './srgb-reference.js';
const name=s=>PDFName.of(s),MAX_PROFILE=8*1024*1024;
const signature=(b,p)=>String.fromCharCode(...b.subarray(p,p+4));
const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const ideal=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const primaries={rXYZ:[.43607,.22249,.01392],gXYZ:[.38506,.71690,.09708],bXYZ:[.14308,.06061,.71410]};
export function isStandardSRGB(bytes){
 try{
  if(bytes.length<132||bytes.length>MAX_PROFILE||signature(bytes,36)!=='acsp'||signature(bytes,12)!=='mntr'||signature(bytes,16)!=='RGB '||signature(bytes,20)!=='XYZ ')return false;
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=d.getUint32(128),tags=new Map(),fixed=p=>d.getInt32(p)/65536;
  if(d.getUint32(0)!==bytes.length||n>256||132+n*12>bytes.length)return false;
  for(let i=0;i<n;i++){let p=132+i*12,k=signature(bytes,p),o=d.getUint32(p+4),z=d.getUint32(p+8);if(o<132||z<8||o+z>bytes.length||tags.has(k))return false;tags.set(k,{o,z});}
  // A device-link / LUT / gamut profile could override the matrix and TRCs.
  for(const k of tags.keys())if(/^(A2B|B2A|D2B|B2D|M2A|A2M)/.test(k))return false;
  for(const [k,v] of Object.entries(primaries)){const t=tags.get(k);if(!t||t.z<20||signature(bytes,t.o)!=='XYZ ')return false;for(let i=0;i<3;i++)if(Math.abs(fixed(t.o+8+4*i)-v[i])>.0008)return false;}
  const wt=tags.get('wtpt');if(!wt||wt.z<20||signature(bytes,wt.o)!=='XYZ ')return false;
  let white=[fixed(wt.o+8),fixed(wt.o+12),fixed(wt.o+16)];if(![[.9642,1,.8249],[.95047,1,1.08883]].some(a=>a.every((v,i)=>Math.abs(v-white[i])<.008)))return false;
  const curve=t=>{
   const p=t.o,kind=signature(bytes,p);
   if(kind==='curv'){
    if(t.z<12)return null;const n=d.getUint32(p+8);
    if(n===0)return x=>x;if(n===1&&t.z>=14){const g=d.getUint16(p+12)/256;return x=>x**g;}
    if(n<2||n>65536||12+n*2>t.z)return null;
    return x=>{const q=x*(n-1),i=Math.min(n-2,Math.floor(q)),a=d.getUint16(p+12+i*2)/65535,b=d.getUint16(p+14+i*2)/65535;return a+(b-a)*(q-i);}
   }
   if(kind==='para'&&t.z>=12){const f=d.getUint16(p+8),cnt=[1,3,4,5,7][f];if(!cnt||12+4*cnt>t.z)return null;const [g,a,b,c,k,e,j]=Array.from({length:cnt},(_,i)=>fixed(p+12+i*4));return x=>f===0?x**g:f===1?(x>=-b/a?(a*x+b)**g:0):f===2?(x>=-b/a?(a*x+b)**g+c:c):f===3?(x>=k?(a*x+b)**g:c*x):(x>=k?(a*x+b)**g+e:c*x+j);}
   return null;
  };
  for(const k of ['rTRC','gTRC','bTRC']){const t=tags.get(k);if(!t)return false;const f=curve(t);if(!f)return false;for(let i=0;i<=4096;i++){let x=i/4096,y=f(x);if(!Number.isFinite(y)||Math.abs(y-ideal(x))>.0012)return false;}}
  return true;
 }catch{return false;}
}
async function boundedInflate(data){
 const r=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();let chunks=[],size=0;
 try{while(true){const {done,value}=await r.read();if(done)break;size+=value.length;if(size>MAX_PROFILE)throw Error('ICC-профиль PDF превышает предел');chunks.push(value);}}
 finally{try{await r.cancel()}catch{}}
 const b=new Uint8Array(size);let pos=0;for(const c of chunks){b.set(c,pos);pos+=c.length;}return b;
}
// Bounded PDF ASCII85 decoder for native ImageMagick ICC streams.
export function decodeASCII85(input){
 if(input.length>MAX_PROFILE)throw Error('ICC-профиль PDF превышает предел');
 const output=new Uint8Array(Math.min(MAX_PROFILE,input.length*4));let written=0,group=[],ended=false,p=0;
 const ws=c=>c===0||c===9||c===10||c===12||c===13||c===32;
 while(p<input.length&&ws(input[p]))p++;
 if(input[p]===60&&input[p+1]===126)p+=2;
 function emit(n,count){if(!Number.isSafeInteger(n)||n>0xffffffff||written+count>output.length)throw Error('Повреждён ASCII85 ICC');for(let i=0;i<count;i++)output[written++]=Math.floor(n/256**(3-i))&255}
 function flush(count){let n=0;for(let i=0;i<5;i++)n=n*85+(group[i]??84);emit(n,count);group=[]}
 for(;p<input.length;p++){
  const c=input[p];if(ws(c))continue;
  if(c===126&&input[p+1]===62){if(group.length===1)throw Error('Повреждён ASCII85 ICC');if(group.length)flush(group.length-1);ended=true;p+=2;break}
  if(c===122&&group.length===0){emit(0,4);continue}
  if(c<33||c>117)throw Error('Повреждён ASCII85 ICC');
  group.push(c-33);if(group.length===5)flush(4);
 }
 if(!ended)throw Error('Незавершённый ASCII85 ICC');for(;p<input.length;p++)if(!ws(input[p]))throw Error('Лишние данные ASCII85 ICC');
 return output.slice(0,written);
}
async function readProfile(stream,ctx){
 if(!(stream instanceof PDFRawStream))throw Error('Не удалось прочитать ICC-профиль PDF');
 const data=stream.getContents();if(!data.length||data.length>MAX_PROFILE)throw Error('ICC-профиль PDF превышает предел');
 let filter=ctx.lookup(stream.dict.get(name('Filter'))),filters=filter instanceof PDFArray?Array.from({length:filter.size()},(_,i)=>ctx.lookup(filter.get(i))):filter?[filter]:[];
 if(!filters.length)return new Uint8Array(data);
 let decoded=new Uint8Array(data);
 const kinds=filters.map(f=>f?.toString());
 if(kinds.length>2||kinds.some(f=>!['/ASCII85Decode','/A85','/FlateDecode','/Fl'].includes(f)))throw Error('Способ сжатия ICC-профиля PDF не поддерживается.');
 for(const f of kinds)decoded=['/ASCII85Decode','/A85'].includes(f)?decodeASCII85(decoded):await boundedInflate(decoded);
 if(!decoded.length)throw Error('Пустой ICC-профиль PDF');
 return decoded;
}
export async function inspectPDFColor(input,allowConvert=false){
 const pdf=await PDFDocument.load(input,{updateMetadata:false,throwOnInvalidObject:true});
 const ctx=pdf.context,streams=new Set(),visited=new Set();let explicitOther=false;
 // Examine all declared ICCBased spaces and output intents, including those
 // stored inside compressed object streams; err conservatively on ambiguity.
 function inspect(o,depth=0){
  if(depth>32||visited.size>500000)throw Error('Слишком сложная структура цветовых пространств PDF');
  if(!o||visited.has(o))return;visited.add(o);
  if(o instanceof PDFArray){
   const kind=ctx.lookup(o.get(0))?.toString();
   if(kind==='/ICCBased'){const stream=ctx.lookup(o.get(1));if(!stream)throw Error('ICC-профиль PDF отсутствует');streams.add(stream);}
   // Non-device custom colorspaces cannot be assumed to have a single sRGB profile.
   if(['/CalRGB','/CalGray','/Lab','/DeviceN','/Separation'].includes(kind))explicitOther=true;
   for(let i=0;i<o.size();i++)inspect(o.get(i),depth+1);
  }else if(o instanceof PDFDict){
   for(const [k,v] of o.entries()){
    if(k.toString()==='/DestOutputProfile'){const stream=ctx.lookup(v);if(!stream)throw Error('OutputIntent ICC отсутствует');streams.add(stream);}
    // Some profiles are embedded as arrays in dictionary resources.
    if(k.toString()==='/ColorSpace'&&v.toString()==='/DeviceCMYK')explicitOther=true;
    inspect(v,depth+1);
   }
  }else if(o instanceof PDFRawStream)inspect(o.dict,depth+1);
 }
 for(const [,o] of ctx.enumerateIndirectObjects())inspect(o);
 if(streams.size>64)throw Error('Слишком много цветовых профилей PDF');
 let profiles=[];
 for(const stream of streams){let b=await readProfile(stream,ctx);if(!profiles.some(p=>equal(p,b)))profiles.push(b);}
 const allSrgb=profiles.every(isStandardSRGB);
 if(profiles.length===1&&allSrgb)return {icc:profiles[0],sourceMatched:true,sourceCount:1,mode:'preserved',mixed:explicitOther};
 if((explicitOther||profiles.length>1||!allSrgb)&&!allowConvert)throw Error('PDF содержит несовместимые или несколько цветовых пространств. Точное сохранение общего ICC невозможно; для явной растеризации в sRGB включите разрешение преобразования цветов.');
 // Untagged pages have no embedded ICC; a deliberate default is required.
 return {icc:standardSRGB(),sourceMatched:false,sourceCount:profiles.length,mode:profiles.length||explicitOther?'converted':'assigned'};
}
