// Native RFC 8259 reader, independent verification with the old JS parser.
// The frame keeps numbers as source lexemes to retain IEEE-754 JS semantics.
const MiB=1048576,MAX=8*MiB,MAX_FRAME=20*MiB,MAX_ROWS=50000,MAX_COLS=512,MAX_CELLS=250000;
export const JSON_HASH='3297dce635fe383d3d66fa54b2e172ff21ab6b47f9f0ce9985e30ea3f09f964c';
const fail=s=>{throw Error('Blood JSON: '+s)};
export function decodeJsonFrame(frame){
 if(!(frame instanceof Uint8Array)||frame.length<5||frame.length>MAX_FRAME)fail('размер кадра');
 const d=new DataView(frame.buffer,frame.byteOffset,frame.byteLength),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});let p=0;
 const u32=()=>{if(p+4>frame.length)fail('граница кадра');const n=d.getUint32(p,true);p+=4;return n};
 const byte=()=>{if(p>=frame.length)fail('граница кадра');return frame[p++]};
 const str=()=>{const n=u32();if(n>frame.length-p)fail('длина строки');const s=dec.decode(frame.subarray(p,p+n));p+=n;return s};
 const scalar=()=>{switch(byte()){
  case 0:return null;case 1:return false;case 2:return true;case 3:return str();
  case 4:{const s=str();if(!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s))fail('число');
   const n=Number(s);if(!Number.isFinite(n)||Number.isInteger(n)&&!Number.isSafeInteger(n))fail('точность');return n}
  default:fail('тип ячейки')
 }};
 const n=u32(),mode=byte();if(n>MAX_ROWS||mode>1||mode===1&&(!n||n+1>MAX_ROWS))fail('строки');
 const rows=[],headers=new Set();let cols=0,cells=0;
 for(let y=0;y<n;y++){
  const m=u32();cols=Math.max(cols,m);cells+=m;if(m>MAX_COLS||cells>MAX_CELLS||cols*n>MAX_CELLS)fail('размер таблицы');
  if(mode===0){const r=[];for(let x=0;x<m;x++)r.push(scalar());rows.push(r)}
  else{
   // Null prototype avoids __proto__ setters. Object.keys preserves exactly
   // JS integer-key ordering; duplicate keys keep the last scalar value.
   const obj=Object.create(null);for(let x=0;x<m;x++){const k=str();if(Object.hasOwn(obj,k))fail('повторяющийся ключ');obj[k]=scalar()}
   for(const k of Object.keys(obj)){headers.add(k);if(headers.size>MAX_COLS||headers.size*(n+1)>MAX_CELLS)fail('размер таблицы')}
   rows.push(obj)
  }
 }
 if(p!==frame.length)fail('лишние данные');
 if(!mode)return rows;
 const keys=[...headers];return [keys,...rows.map(r=>keys.map(k=>Object.hasOwn(r,k)?r[k]:null))];
}
export function verifyJsonRows(actual,expected){
 if(actual.length!==expected.length)fail('число строк');
 for(let y=0;y<expected.length;y++){
  if(actual[y].length!==expected[y].length)fail('число столбцов');
  for(let x=0;x<expected[y].length;x++)if(!Object.is(actual[y][x],expected[y][x]))fail('значение ячейки');
 }
 return actual;
}
export async function makeBloodJSON(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==JSON_HASH)fail('контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 function run(input,sep){
  if(!(input instanceof Uint8Array)||input.length>MAX)fail('лимит входа');
  const cap=Math.min(sep==='xlsx'?10*MiB:MAX_FRAME,input.length*3+MiB),len=Math.max(1,input.length),p=e.blood_alloc(len,16)>>>0;
  if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+len,q+cap)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=sep===null?e.json_to_frame(p,input.length,q,cap):sep==='xlsx'?e.json_to_xlsx_frame(p,input.length,q,cap):e.json_to_delimited(p,input.length,sep.charCodeAt(0),q,cap);
   if(n<(sep===null?5:sep==='xlsx'?8:3)||n>cap)fail('структура или лимит '+n);
   const v=new Uint8Array(e.memory.buffer,q,n);
   return sep===null?decodeJsonFrame(v):v.slice();
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,len)}
 }
 return {read(input){return run(input,null)},xlsxFrame(input){return run(input,'xlsx')},writeDelimited(input,sep){if(![',','\t'].includes(sep))fail('разделитель');return run(input,sep)},get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodJSON(){
 try{const r=await fetch(new URL('./json.wasm?v=0222',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodJSON(await r.arrayBuffer())}catch{return null}
}
