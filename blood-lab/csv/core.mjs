// Blood CSV/TSV parser and JSON writer. Browser verifies UTF-8 before entry,
// and independently verifies each field against original text before use.
const MiB=1048576,MAX=8*MiB,MAX_CELLS=250000,MAX_ROWS=50000,MAX_COLS=512;
export const CSV_HASH='535734201f81e086a8672ee25862acce0c02ab3454585193aecd173c8eed10b5';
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
export async function makeBloodCSV(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==CSV_HASH)fail('контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 return {parse(input,source,sep){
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
 try{const r=await fetch(new URL('./csv.wasm?v=0207',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodCSV(await r.arrayBuffer())}catch{return null}
}
