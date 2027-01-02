import {crc32 as zipCRC} from '../zip-core.js?v=0220';
export const MAX_BYTES=16*1024*1024;
export const WASM_HASH='d3ad61a9c52466ee0ff0b62a70072d33da01a36e524c0e4d89c2229004ebbfac';
const table=Uint32Array.from({length:256},(_,i)=>{
  let c=i;
  for(let n=0;n<8;n++)c=c&1?0xedb88320^(c>>>1):c>>>1;
  return c>>>0;
});
export function indexedCRC(bytes){
  let c=0xffffffff;
  for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
const sliceTable=new Uint32Array(2048);
sliceTable.set(table);
for(let k=1;k<8;k++)for(let i=0;i<256;i++){
  const v=sliceTable[(k-1)*256+i];
  sliceTable[k*256+i]=table[v&255]^(v>>>8);
}
export function slicedCRC(bytes){
  let c=0xffffffff,i=0;
  const end=bytes.length-bytes.length%8;
  for(;i<end;i+=8){
    c^=bytes[i]|(bytes[i+1]<<8)|(bytes[i+2]<<16)|(bytes[i+3]<<24);
    c=sliceTable[1792+(c&255)]^sliceTable[1536+((c>>>8)&255)]^
      sliceTable[1280+((c>>>16)&255)]^sliceTable[1024+(c>>>24)]^
      sliceTable[768+bytes[i+4]]^sliceTable[512+bytes[i+5]]^
      sliceTable[256+bytes[i+6]]^sliceTable[bytes[i+7]];
  }
  for(;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
export function synthetic(length){
  if(!Number.isSafeInteger(length)||length<1||length>MAX_BYTES)throw Error('Недопустимый размер теста');
  const bytes=new Uint8Array(length);
  let seed=0x9e3779b9;
  for(let i=0;i<length;i++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    bytes[i]=seed&255;
  }
  return bytes;
}
export async function makeBlood(wasmBytes){
  const checksum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',wasmBytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(checksum!==WASM_HASH)throw Error('Контрольная сумма модуля Blood не совпадает');
  const mod=await WebAssembly.compile(wasmBytes);
  if(WebAssembly.Module.imports(mod).length)throw Error('Модуль Blood использует внешние импорты');
  const {exports:e}=await WebAssembly.instantiate(mod);
  e.__wasm_call_ctors?.();
  return e;
}
const ms=f=>{const t=performance.now();const value=f();return {value,ms:performance.now()-t};};
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
export function benchmark(e,bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length>MAX_BYTES)throw Error('Файл превышает 16 МиБ');
  const n=bytes.length, len=Math.max(1,n);
  const p=e.blood_alloc(len,16)>>>0;
  if(!p||p+n>e.memory.buffer.byteLength)throw Error('Модуль не выделил память');
  try{
    const copy=ms(()=>new Uint8Array(e.memory.buffer,p,n).set(bytes)).ms;
    const methods=[()=>e.crc32(p,n)>>>0,()=>indexedCRC(bytes),()=>zipCRC(bytes),()=>e.crc32_slice8(p,n)>>>0,()=>slicedCRC(bytes)];
    const expected=methods[1]();
    for(const f of methods)if(f()!==expected)throw Error('CRC32 не совпадают');
    const timings=methods.map(()=>[]);
    for(let i=0;i<5;i++){
      for(let j=0;j<methods.length;j++){
        const k=(i+j)%methods.length;
        const r=ms(methods[k]);
        if(r.value!==expected)throw Error('CRC32 не совпадают');
        timings[k].push(r.ms);
      }
    }
    return {size:n,crc:expected.toString(16).padStart(8,'0').toUpperCase(),copy,
      blood:median(timings[0]),indexed:median(timings[1]),zip:median(timings[2]),blood8:median(timings[3]),js8:median(timings[4])};
  }finally{e.blood_free(p,len);}
}
