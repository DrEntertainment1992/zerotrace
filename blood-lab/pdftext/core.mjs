// Independent ASCII text candidate from the pinned Blood PDF reader.
// No candidate is returned to the user until all pages match PDF.js.
const MiB=1048576,MAX=4*MiB,OUT=8*MiB;
export const PDFTEXT_HASH='06cb453a4f01f0895d981ff7ab6418b9035a36029b32a6eb8901a711932c7cc2';
const fail=s=>{throw Error('Blood PDF text: '+s)};
export function pdfTextPages(raw){
 if(!(raw instanceof Uint8Array)||!raw.length||raw.length>OUT||raw[raw.length-1]!==12)fail('границы страниц');
 for(const v of raw)if(v>126||v<32&&![9,10,12,13].includes(v))fail('не ASCII');
 const parts=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw).split('\f');parts.pop();
 if(!parts.length||parts.length>30)fail('число страниц');
 return parts.map(s=>s.trimEnd());
}
export function verifyPDFTextPages(candidate,reference){
 if(!Array.isArray(candidate)||candidate.length!==reference.length||candidate.some((v,i)=>typeof v!=='string'||v!==reference[i]))fail('текст или порядок страниц отличаются');
 return candidate;
}
export async function makeBloodPDFText(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==PDFTEXT_HASH)fail('контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 return {read(input){
  if(!(input instanceof Uint8Array)||input.length>MAX||input.length<8)fail('размер');
  const p=e.blood_alloc(input.length,16)>>>0;if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(OUT,16)>>>0;if(!q||Math.max(p+input.length,q+OUT)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.pdf_to_text(p,input.length,q,OUT);if(n<1||n>OUT)fail('структура или кодировка '+n);
   return pdfTextPages(new Uint8Array(e.memory.buffer,q,n));
  }finally{if(q)e.blood_free(q,OUT);e.blood_free(p,input.length)}
 },get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodPDFText(){
 try{const r=await fetch(new URL('./pdftext.wasm?v=0225',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodPDFText(await r.arrayBuffer())}catch{return null}
}
