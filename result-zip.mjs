// Bundle already-converted immutable Blobs, not the selected originals.
// Store mode avoids re-encoding photographs or allocating one giant raster
// buffer. CRC is computed incrementally from bounded Blob slices.
const MiB=1024**2,MAX_TOTAL=100*MiB,MAX_ENTRIES=1000,SLICE=MiB,encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const abort=signal=>{if(signal?.aborted)throw new DOMException('Отменено','AbortError');};
function safeName(value){
 // Flat, cross-platform filenames; retain names and extensions where safe.
 let name=String(value||'').replace(/\\/g,'/').split('/').pop().normalize('NFC')
   .replace(/[<>:"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/^[. ]+|[. ]+$/g,'')||'file';
 if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name))name='_'+name;
 const dot=name.lastIndexOf('.'),ext=dot>0&&name.length-dot<=16?name.slice(dot):'',stem=ext?name.slice(0,dot):name;
 let trimmed='';for(const cp of stem){if(encoder.encode(trimmed+cp+ext).length>170)break;trimmed+=cp}
 return {stem:trimmed||'file',ext};
}
export function archiveNames(results){
 const used=new Set();
 return results.map(r=>{
  const {stem,ext}=safeName(r.name);let name=stem+ext,seq=1;
  while(used.has(name.toLocaleLowerCase('en-US')))name=stem+' ('+(++seq)+')'+ext;
  used.add(name.toLocaleLowerCase('en-US'));return name;
 });
}
async function blobCRC(blob,signal,progress){
 let c=0xffffffff;
 for(let pos=0;pos<blob.size;pos+=SLICE){abort(signal);const a=new Uint8Array(await blob.slice(pos,pos+SLICE).arrayBuffer());abort(signal);for(let i=0;i<a.length;i++)c=table[(c^a[i])&255]^(c>>>8);progress(a.length);}
 return (c^0xffffffff)>>>0;
}
function header(n){const a=new Uint8Array(n),d=new DataView(a.buffer);return{a,u16:(p,v)=>d.setUint16(p,v,true),u32:(p,v)=>d.setUint32(p,v,true)};}
export async function packResultZIP(results,{signal,onProgress=()=>{},maxBytes=MAX_TOTAL}={}){
 abort(signal);
 if(!Array.isArray(results)||results.length<2||results.length>MAX_ENTRIES)throw Error('ZIP: требуется от 2 до 1000 готовых файлов.');
 if(results.some(r=>!(r.blob instanceof Blob)))throw Error('ZIP: готовый файл недоступен.');
 const total=results.reduce((n,r)=>n+r.blob.size,0);
 if(!Number.isSafeInteger(total)||total>Math.min(MAX_TOTAL,maxBytes))throw Error('ZIP: превышен общий лимит готовых файлов.');
 const names=archiveNames(results),local=[],central=[];
 let offset=0,done=0,centralSize=0;
 for(let i=0;i<results.length;i++){
  abort(signal);const blob=results[i].blob,name=encoder.encode(names[i]),n=name.length,size=blob.size;
  const crc=await blobCRC(blob,signal,k=>{done+=k;onProgress({bytes:done,total,index:i,count:results.length});});
  // 1980-01-01 fixed DOS date protects private timestamps. UTF-8 flag.
  const l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,33);l.u32(14,crc);l.u32(18,size);l.u32(22,size);l.u16(26,n);
  const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,33);c.u32(16,crc);c.u32(20,size);c.u32(24,size);c.u16(28,n);c.u32(42,offset);
  local.push(l.a,name,blob);central.push(c.a,name);offset+=30+n+size;centralSize+=46+n;
 }
 abort(signal);
 const end=header(22);end.u32(0,0x06054b50);end.u16(8,results.length);end.u16(10,results.length);end.u32(12,centralSize);end.u32(16,offset);
 return {blob:new Blob([...local,...central,end.a],{type:'application/zip'}),name:'ZeroTrace-results.zip',names};
}
