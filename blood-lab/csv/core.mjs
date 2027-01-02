// Blood CSV/TSV parser and JSON writer. Browser verifies UTF-8 before entry,
// and independently verifies each field against original text before use.
const MiB=1048576,MAX=8*MiB,MAX_CELLS=250000,MAX_ROWS=50000,MAX_COLS=512;
export const CSV_HASH='1250eab30a2a5a3d00fa79314e7297710b77be33d9b559c5258143409d3252a1';
const fail=s=>{throw Error('Blood CSV: '+s)};
export function verifyCSVRows(source,sep,rows){
 if(!Array.isArray(rows)||rows.length>MAX_ROWS)fail('строки');
 let p=0,cols=0;
 for(let y=0;y<rows.length;y++){
  const row=rows[y];if(p>=source.length||!Array.isArray(row)||!row.length||row.length>MAX_COLS)fail('структура');
  cols=Math.max(cols,row.length);if(cols*rows.length>MAX_CELLS)fail('размер');
  for(let x=0;x<row.length;x++){
   const cell=row[x];if(typeof cell!=='string')fail('тип ячейки');
   if(source[p]==='"'){
    p++;
    const escaped=cell.includes('"')?cell.replaceAll('"','""'):cell;
    if(!source.startsWith(escaped,p)||source[p+escaped.length]!=='"')fail('изменена ячейка');
    p+=escaped.length+1;
   }else{
    if(cell.includes(sep)||/["\r\n]/.test(cell)||!source.startsWith(cell,p))fail('изменена ячейка');
    p+=cell.length;
   }
   if(x+1<row.length){if(source[p++]!==sep)fail('разделитель')}
   else if(p<source.length){
    if(source[p]==='\r'){p++;if(source[p]==='\n')p++}
    else if(source[p]==='\n')p++;
    else fail('граница строки');
   }else if(y!==rows.length-1)fail('лишняя строка');
  }
 }
 if(p!==source.length)fail('неполный разбор');
 return {rows:rows.length,cols};
}
// Compare with the canonical old output without constructing a second
// full CSV string. BOM, quoting and CRLF must also match exactly.
export function verifyCSVWritten(bytes,rows,sep){
 if(bytes.length<3||bytes[0]!==239||bytes[1]!==187||bytes[2]!==191)fail('BOM');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(3));let p=0;
 for(const row of rows){
  for(let x=0;x<row.length;x++){
   if(x&&text[p++]!==sep)fail('разделитель результата');
   const cell=row[x],quote=cell.includes(sep)||/["\r\n]/.test(cell);
   if(quote&&text[p++]!=='"')fail('кавычка результата');
   const value=quote&&cell.includes('"')?cell.replaceAll('"','""'):cell;
   if(!text.startsWith(value,p))fail('изменена ячейка результата');p+=value.length;
   if(quote&&text[p++]!=='"')fail('кавычка результата');
  }
  if(text[p++]!=='\r'||text[p++]!=='\n')fail('граница строки результата');
 }
 if(p!==text.length)fail('лишние данные результата');
}
export function frameRows(rows){
 // Upper bound for UTF-8 bytes from UTF-16 code units; encodeInto does
 // not allocate one temporary Uint8Array per cell.
 let cap=4,min=4;
 for(const r of rows){cap+=4;min+=4;for(const v of r){cap+=4+3*v.length;min+=4+v.length;if(min>10*MiB)fail('лимит буфера строк')}}
 const b=new Uint8Array(Math.min(cap,10*MiB)),d=new DataView(b.buffer),enc=new TextEncoder();let p=4;d.setUint32(0,rows.length,true);
 for(const r of rows){if(p+4>b.length)fail('лимит буфера строк');d.setUint32(p,r.length,true);p+=4;
  for(const v of r){if(p+4>b.length)fail('лимит буфера строк');const at=p;p+=4;const z=enc.encodeInto(v,b.subarray(p));if(z.read!==v.length)fail('лимит буфера строк');d.setUint32(at,z.written,true);p+=z.written}
 }
 return b.subarray(0,p);
}
export async function makeBloodCSV(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==CSV_HASH)fail('контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 function write(input,rows,sep,sourceSep=null){
  if(!(input instanceof Uint8Array)||input.length>(sourceSep===null?10:8)*MiB||![',','\t'].includes(sep))fail('параметры записи');
  const cap=Math.min(25*MiB,2*input.length+MiB),len=Math.max(1,input.length),p=e.blood_alloc(len,16)>>>0;
  if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+len,q+cap)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=sourceSep===null?e.rows_to_delimited(p,input.length,sep.charCodeAt(0),q,cap):e.table_to_delimited(p,input.length,sourceSep.charCodeAt(0),sep.charCodeAt(0),q,cap);
   if(n<3||n>cap)fail('запись '+n);
   const bytes=new Uint8Array(e.memory.buffer,q,n).slice();verifyCSVWritten(bytes,rows,sep);return bytes;
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,len)}
 }
 return {writeSource(input,rows,sourceSep,sep){return write(input,rows,sep,sourceSep)},
 writeRows(rows,sep){return write(frameRows(rows),rows,sep)},
 parse(input,source,sep){
  if(!(input instanceof Uint8Array)||input.length>MAX||![',',';','\t'].includes(sep))fail('параметры');
  // Most data needs one byte per source byte plus JSON punctuation. Cap
  // pathological escape expansion; JS fallback handles larger JSON results.
  const cap=Math.min(25*MiB,3*input.length+MiB),len=Math.max(1,input.length),p=e.blood_alloc(len,16)>>>0;
  if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+len,q+cap)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.table_to_json(p,input.length,sep.charCodeAt(0),q,cap);
   if(n<2||n>cap)fail('формат или лимит '+n);
   const json=new Uint8Array(e.memory.buffer,q,n).slice();
   const rows=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(json));
   const dimensions=verifyCSVRows(source,sep,rows);
   return {rows,json,dimensions};
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,len)}
 },get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodCSV(){
 try{const r=await fetch(new URL('./csv.wasm?v=0214',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodCSV(await r.arrayBuffer())}catch{return null}
}
