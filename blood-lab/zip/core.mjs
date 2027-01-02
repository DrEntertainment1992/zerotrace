// Raw RFC 1951 DEFLATE, not a zlib wrapper. Keep ZIP parsing, CRC and limits in JS.
const MiB=1048576,MAX=8*MiB,COMP_MAX=MAX+65536;
export const ZIP_HASH='9b7338bb966bbf931536f3d858ef0dcab7692ba9a1f6ecd7bed292d53c9df8de';
export async function makeBloodZIP(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==ZIP_HASH)throw Error('Blood ZIP: контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)throw Error('Blood ZIP: импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 function run(input,cap,method){
  const n=Math.max(1,input.length),m=Math.max(1,cap),p=e.blood_alloc(n,16)>>>0;
  if(!p)throw Error('Blood ZIP: память');
  let q=0;try{
   q=e.blood_alloc(m,16)>>>0;if(!q||p+n>e.memory.buffer.byteLength||q+m>e.memory.buffer.byteLength)throw Error('Blood ZIP: память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const length=e[method](p,input.length,q,cap);
   if(length<0||length>cap)throw Error('Blood ZIP: поток DEFLATE не прошёл проверку');
   return new Uint8Array(e.memory.buffer,q,length).slice();
  }finally{if(q)e.blood_free(q,m);e.blood_free(p,n)}
 }
 return {compress(input){if(!input.length||input.length>MAX) return null;return run(input,Math.min(COMP_MAX,input.length+65536),'zip_deflate')},
  decompress(input,size){if(!input.length||input.length>COMP_MAX||size<0||size>MAX)return null;return run(input,size,'zip_inflate')},
  get heapBytes(){return e.memory.buffer.byteLength}};
}
// Workers only; a failed/unsupported WASM module never blocks the original path.
export async function loadBloodZIP(){
 try{
  const res=await fetch(new URL('./zip.wasm?v=0188',import.meta.url),{credentials:'same-origin'});
  if(!res.ok)return null;
  return await makeBloodZIP(await res.arrayBuffer());
 }catch{return null}
}
