// Native Blood page copier. The separate verification checks the page graph
// and every reachable raw stream against the source before use.
const MiB=1048576,MAX=12*MiB,OUT=24*MiB;
export const PDFMERGE_HASH='09db1880e2ccec03cd237d594736c1d762f249e47ec9dbb54bdc430b16b16563';
const fail=s=>{throw Error('Blood PDF merge: '+s)};
export function framePDFs(inputs){
 if(!Array.isArray(inputs)||inputs.length<2||inputs.length>20)fail('число файлов');
 let n=4;for(const b of inputs){if(!(b instanceof Uint8Array)||b.length<8||b.length>8*MiB)fail('размер PDF');n+=4+b.length;if(n>MAX)fail('общий размер')}
 const frame=new Uint8Array(n),d=new DataView(frame.buffer);d.setUint32(0,inputs.length,true);let p=4;
 for(const b of inputs){d.setUint32(p,b.length,true);p+=4;frame.set(b,p);p+=b.length}
 return frame;
}
export async function makeBloodPDFMerge(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==PDFMERGE_HASH)fail('контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 return {merge(inputs){
  const input=framePDFs(inputs),cap=Math.min(OUT,input.length*2+MiB),p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+input.length,q+cap)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.merge_pdfs(p,input.length,q,cap);if(n<256||n>cap)fail('структура или лимит '+n);
   return new Uint8Array(e.memory.buffer,q,n).slice();
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
 },get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodPDFMerge(){
 try{const r=await fetch(new URL('./pdfmerge.wasm?v=0225',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodPDFMerge(await r.arrayBuffer())}catch{return null}
}
