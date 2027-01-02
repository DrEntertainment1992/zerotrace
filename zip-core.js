import {Inflate,zipSync,Zip,ZipPassThrough,deflateSync} from './vendor/fflate/fflate.mjs';
const MiB=1024**2, decoder=new TextDecoder('utf-8',{fatal:true});
export const ZIP_LIMIT=60*MiB, ZIP_ENTRIES=300;
// Slicing-by-8 keeps CRC verification independent of the native codec.
const crcTables=Array.from({length:8},()=>new Uint32Array(256));
for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcTables[0][i]=c}
for(let n=1;n<8;n++)for(let i=0;i<256;i++){const c=crcTables[n-1][i];crcTables[n][i]=crcTables[0][c&255]^(c>>>8)}
const [t0,t1,t2,t3,t4,t5,t6,t7]=crcTables;
export function crc32(bytes){
 let c=0xffffffff,i=0;const len=bytes.length;
 for(;i+8<=len;i+=8){
  const a=c^(bytes[i]|bytes[i+1]<<8|bytes[i+2]<<16|bytes[i+3]<<24);
  c=t7[a&255]^t6[(a>>>8)&255]^t5[(a>>>16)&255]^t4[a>>>24]^t3[bytes[i+4]]^t2[bytes[i+5]]^t1[bytes[i+6]]^t0[bytes[i+7]];
 }
 for(;i<len;i++)c=t0[(c^bytes[i])&255]^(c>>>8);
 return (c^0xffffffff)>>>0;
}
function fail(s){throw Error('ZIP: '+s)}
function nameOf(bytes,flags){
 let name;
 try{name=decoder.decode(bytes)}catch{fail('нужны имена UTF-8 (старые кодировки не поддерживаются)')}
 if(!(flags&2048)&&bytes.some(x=>x>127))fail('имена не отмечены как UTF-8');
 if(!name||name.length>240||/[\\:\x00-\x1f\x7f]/.test(name)||name.startsWith('/')||name.split('/').some((x,i,a)=>x==='..'||x==='.'||(!x&&i!==a.length-1)))fail('небезопасный путь');
 return name;
}
export function openZip(bytes,{limit=ZIP_LIMIT,maxEntries=ZIP_ENTRIES,codec=null}={}){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),d=new DataView(b.buffer,b.byteOffset,b.byteLength);
 const u16=p=>d.getUint16(p,true),u32=p=>d.getUint32(p,true);
 let e=-1;for(let p=b.length-22;p>=Math.max(0,b.length-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===b.length){e=p;break}
 if(e<0)fail('не найден каталог');
 const count=u16(e+10),len=u32(e+12),off=u32(e+16);
 if(u16(e+4)||u16(e+6)||count!==u16(e+8)||count>maxEntries||off+len!==e)fail('многотомный, ZIP64 или слишком большой архив');
 const records=[],seen=new Set();let p=off,total=0;
 for(let i=0;i<count;i++){
  if(p+46>e||u32(p)!==0x02014b50)fail('повреждён каталог');
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24),n=u16(p+28),x=u16(p+30),c=u16(p+32),local=u32(p+42),end=p+46+n+x+c;
  if(end>e||u16(p+34)||flags&~(2|4|8|2048)||![0,8].includes(method))fail('шифрование или неподдерживаемый метод');
  const name=nameOf(b.subarray(p+46,p+46+n),flags);
  const unix=u16(p+4)>>>8,mode=u32(p+38)>>>16;if(unix===3&&(mode&0xf000)===0xa000)fail('символические ссылки запрещены');
  if(seen.has(name)||local+30>off||u32(local)!==0x04034b50)fail('дубли или повреждён заголовок');seen.add(name);
  const ln=u16(local+26),lx=u16(local+28),start=local+30+ln+lx;
  if(start+compressed>off||u16(local+6)!==flags||u16(local+8)!==method||nameOf(b.subarray(local+30,local+30+ln),flags)!==name)fail('несогласованные заголовки');
  if(!(flags&8)&&(u32(local+14)!==crc||u32(local+18)!==compressed||u32(local+22)!==size))fail('несогласованные размеры');
  if(method===0&&compressed!==size)fail('некорректный размер');
  total+=size;if(size>limit||total>limit)fail('распакованный объём превышает предел');
  if(name.endsWith("/")&&size)fail("каталог содержит данные");
  records.push({name,method,crc,size,compressed,start,local});p=end;
 }
 if(p!==e)fail('лишние записи каталога');
 const sorted=[...records].sort((a,b)=>a.local-b.local);for(let i=1;i<sorted.length;i++)if(sorted[i-1].start+sorted[i-1].compressed>sorted[i].local)fail('перекрывающиеся записи');
 function extract(index){
  const r=records[index];if(!Number.isInteger(index)||!r)fail("запись не найдена");
  let data;
  if(r.method===0)data=b.slice(r.start,r.start+r.compressed);
  else{
   const compressed=b.subarray(r.start,r.start+r.compressed);
   // Native decoder is bounded by the validated central-directory size.
   // CRC and length are always validated in JS, including native results.
   if(codec)try{
    const candidate=codec.decompress(compressed,r.size);
    if(candidate instanceof Uint8Array&&candidate.length===r.size&&crc32(candidate)===r.crc){codec.onNative?.('inflate');return candidate;}
   }catch{}
   if(!data)data=inflateBounded(compressed,r.size);
  }
  if(crc32(data)!==r.crc)fail('контрольная сумма CRC32 не совпадает');
  return data;
 }
 function verify(index,data){
  const r=records[index];if(!Number.isInteger(index)||!r||!(data instanceof Uint8Array)||data.length!==r.size)fail('размер после распаковки не совпадает');
  if(crc32(data)!==r.crc)fail('контрольная сумма CRC32 не совпадает');
  return true;
 }
 return {entries:records.map((r,index)=>({index,name:r.name,size:r.size,compressed:r.compressed,directory:r.name.endsWith('/')})),extract,verify};
}
export function unpackZip(bytes,options){
 const archive=openZip(bytes,options),out=[];
 for(const entry of archive.entries){
  const data=archive.extract(entry.index);
  if(!entry.directory)out.push({name:entry.name,bytes:data});
 }
 return out;
}
function inflateBounded(compressed,size){
 const data=new Uint8Array(size);let used=0,ended=false;
 const inflate=new Inflate((chunk,final)=>{if(used+chunk.length>size)fail('размер после распаковки не совпадает');data.set(chunk,used);used+=chunk.length;ended=final});
 if(!compressed.length)fail('пустой поток DEFLATE');
 for(let p=0;p<compressed.length;p+=4096){const end=Math.min(p+4096,compressed.length);inflate.push(compressed.subarray(p,end),end===compressed.length)}
 if(!ended||used!==size)fail('неполный поток DEFLATE');
 return data;
}
export function packZip(files,codec=null){
 if(!files.length||files.length>ZIP_ENTRIES)fail('нет файлов или слишком много файлов');
 const obj=Object.create(null);let total=0;
 for(const f of files){const name=nameOf(new TextEncoder().encode(f.name),2048);if(name.endsWith('/')||Object.hasOwn(obj,name))fail('одинаковые имена файлов');total+=f.bytes.length;if(total>ZIP_LIMIT)fail('суммарный размер больше 60 МБ');obj[name]=f.bytes}
 if(!codec)return zipSync(obj,{level:3});
 // Reuse the existing ZIP writer, including CRC and data descriptors. For
 // each member, verify Blood's compressed bytes independently before use.
 const chunks=[];let totalBytes=0,finished=false;
 const zip=new Zip((error,chunk,final)=>{if(error)throw error;chunks.push(chunk);totalBytes+=chunk.length;finished=final;});
 for(const [name,bytes] of Object.entries(obj)){
  let raw=null,native=false;
  try{
   const candidate=codec.compress(bytes);
   if(candidate instanceof Uint8Array&&candidate.length){
    const checked=inflateBounded(candidate,bytes.length);
    let equal=true;for(let i=0;i<checked.length;i++)if(checked[i]!==bytes[i]){equal=false;break;}
    if(equal){raw=candidate;native=true;}
   }
  }catch{}
  if(!raw)raw=deflateSync(bytes,{level:3});
  const file=new ZipPassThrough(name);
  // Already compressed images/media often get larger in DEFLATE.
  if(raw.length<bytes.length){
   file.compression=8;file.flag=0;file.process=(_chunk,final)=>file.ondata(null,raw,final);
   if(native)codec.onNative?.('deflate');
  }
  file.mtime=new Date(1980,0,1);
  zip.add(file);file.push(bytes,true);
 }
 zip.end();if(!finished)fail('архив не завершён');
 const output=new Uint8Array(totalBytes);let p=0;for(const c of chunks){output.set(c,p);p+=c.length;}
 return output;
}
