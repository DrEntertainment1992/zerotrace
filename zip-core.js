import {Inflate,zipSync} from './vendor/fflate/fflate.mjs';
const MiB=1024**2, decoder=new TextDecoder('utf-8',{fatal:true});
export const ZIP_LIMIT=60*MiB, ZIP_ENTRIES=300;
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export function crc32(bytes){let c=0xffffffff;for(const x of bytes)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function fail(s){throw Error('ZIP: '+s)}
function nameOf(bytes,flags){
 let name;
 try{name=decoder.decode(bytes)}catch{fail('нужны имена UTF-8 (старые кодировки не поддерживаются)')}
 if(!(flags&2048)&&bytes.some(x=>x>127))fail('имена не отмечены как UTF-8');
 if(!name||name.length>240||/[\\:\x00-\x1f\x7f]/.test(name)||name.startsWith('/')||name.split('/').some((x,i,a)=>x==='..'||x==='.'||(!x&&i!==a.length-1)))fail('небезопасный путь');
 return name;
}
export function openZip(bytes,{limit=ZIP_LIMIT,maxEntries=ZIP_ENTRIES}={}){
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
   data=new Uint8Array(r.size);let used=0,ended=false;
   const inflate=new Inflate((chunk,final)=>{if(used+chunk.length>r.size)fail('размер после распаковки не совпадает');data.set(chunk,used);used+=chunk.length;ended=final});
   if(!r.compressed)fail('пустой поток DEFLATE');
   for(let p=0;p<r.compressed;p+=4096){const end=Math.min(p+4096,r.compressed);inflate.push(b.subarray(r.start+p,r.start+end),end===r.compressed)}
   if(!ended||used!==r.size)fail('неполный поток DEFLATE');
  }
  if(crc32(data)!==r.crc)fail('контрольная сумма CRC32 не совпадает');
  return data;
 }
 return {entries:records.map((r,index)=>({index,name:r.name,size:r.size,compressed:r.compressed,directory:r.name.endsWith('/')})),extract};
}
export function unpackZip(bytes,options){
 const archive=openZip(bytes,options),out=[];
 for(const entry of archive.entries){
  const data=archive.extract(entry.index);
  if(!entry.directory)out.push({name:entry.name,bytes:data});
 }
 return out;
}
export function packZip(files){
 if(!files.length||files.length>ZIP_ENTRIES)fail('нет файлов или слишком много файлов');
 const obj=Object.create(null);let total=0;
 for(const f of files){const name=nameOf(new TextEncoder().encode(f.name),2048);if(name.endsWith('/')||Object.hasOwn(obj,name))fail('одинаковые имена файлов');total+=f.bytes.length;if(total>ZIP_LIMIT)fail('суммарный размер больше 60 МБ');obj[name]=f.bytes}
 return zipSync(obj,{level:3});
}
