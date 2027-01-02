import {externalPackage,verifyExternal} from './external.mjs?v=0223';
import {unpackZip,openZip} from '../../zip-core.js?v=0223';
const MiB=1048576,MAX=10*MiB,fail=s=>{throw Error('Blood XLSX: '+s)};
export const XLSX_HASH='a22b0d30848ac57491e16e0bdada1fdf62885c34f5cb38673566d61775d274df';
const parts=['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/worksheets/sheet1.xml'];
function checkXlsxRows(rows){
 const n=rows.length,m=rows.reduce((max,r)=>Math.max(max,r.length),0);
 if(!n||!m||n>50000||m>512||n*m>250000)fail('размер');
 for(const row of rows)for(const v of row){
  if(v===null||typeof v==='boolean')continue;
  if(typeof v==='number'&&Number.isFinite(v)&&(!Number.isInteger(v)||Number.isSafeInteger(v)))continue;
  if(typeof v!=='string'||v.length>32767||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(v)||/_x[0-9a-f]{4}_/iu.test(v)||/[\ud800-\udfff]/u.test(v))fail('специальный XML-текст или тип');
 }
}
// Cheap early mismatch check (not the final workbook verification). This
// makes record header ordering or noncanonical first-row numbers fall back
// before running a costly ZIP compression of a doomed candidate.
function checkFrameFirstRow(input,rows){
 if(!(input instanceof Uint8Array)||input.length<12)fail('кадр');
 const d=new DataView(input.buffer,input.byteOffset,input.byteLength);
 const n=rows.length,m=rows.reduce((max,r)=>Math.max(max,r.length),0);
 if(d.getUint32(0,true)!==n||d.getUint32(4,true)!==m||d.getUint32(8,true)!==rows[0].length)fail('размер кадра');
 const dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});let p=12;
 for(const v of rows[0]){
  if(p+5>input.length)fail('границы кадра');const kind=input[p],len=d.getUint32(p+1,true);p+=5;
  if(len>input.length-p)fail('границы кадра');const text=dec.decode(input.subarray(p,p+len));p+=len;
  const k=v===null?0:typeof v==='string'?1:typeof v==='number'?2:3;
  const expected=v===null?'':typeof v==='boolean'?(v?'1':'0'):String(v);
  if(kind!==k||text!==expected)fail('первая строка кадра');
 }
}
export function frameXlsx(rows){
 const n=rows.length,m=rows.reduce((max,r)=>Math.max(max,r.length),0);
 if(!n||!m||n>50000||m>512||n*m>250000)fail('размер');
 let size=8,min=8;
 // Normalize numeric scalars exactly as JS String, maintain string type.
 const clean=rows.map(row=>{size+=4;min+=4;return row.map(v=>{
  let kind,s;
  if(v===null){kind=0;s=''}else if(typeof v==='boolean'){kind=3;s=v?'1':'0'}else if(typeof v==='number'&&Number.isFinite(v)&&(!Number.isInteger(v)||Number.isSafeInteger(v))){kind=2;s=String(v)}
  else if(typeof v==='string'){
   kind=1;s=v;if(s.length>32767||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s)||/_x[0-9a-f]{4}_/iu.test(s)||/[\ud800-\udfff]/u.test(s))fail('специальный XML-текст');
  }else fail('тип');
  size+=5+3*s.length;min+=5+s.length;if(min>MAX)fail('лимит буфера');return {kind,s};
 })});
 const b=new Uint8Array(Math.min(size,MAX)),d=new DataView(b.buffer),enc=new TextEncoder();d.setUint32(0,n,true);d.setUint32(4,m,true);let p=8;
 for(const row of clean){if(p+4>b.length)fail('лимит буфера');d.setUint32(p,row.length,true);p+=4;
  for(const {kind,s} of row){if(p+5>b.length)fail('лимит буфера');b[p]=kind;const at=p+1;p+=5;
   const z=enc.encodeInto(s,b.subarray(p));if(z.read!==s.length)fail('лимит буфера');d.setUint32(at,z.written,true);p+=z.written;
  }
 }
 return b.subarray(0,p);
}
// The native reader returns the same typed frame as the writer, with
// missing cells explicitly filled with null. Never coerce strings to numbers.
export function decodeXlsxFrame(bytes,external=false){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
 if(bytes.length<8||bytes.length>15*MiB)fail('буфер чтения');
 const n=d.getUint32(0,true),m=d.getUint32(4,true);if(!n||!m||n>50000||m>512||n*m>250000)fail('размер');
 let p=8;const rows=[];
 for(let y=0;y<n;y++){
  if(p+4>bytes.length||d.getUint32(p,true)!==m)fail('строка');p+=4;
  const row=[];
  for(let x=0;x<m;x++){
   if(p+5>bytes.length)fail('ячейка');const kind=bytes[p],len=d.getUint32(p+1,true);p+=5;
   if(p+len>bytes.length||kind>3)fail('границы ячейки');const text=dec.decode(bytes.subarray(p,p+len));p+=len;
   if(kind===0){if(len)fail('пустая ячейка');row.push(null)}
   else if(kind===1){if(text.length>32767||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text)||/_x[0-9a-f]{4}_/iu.test(text))fail('специальный XML-текст');row.push(text)}
   else if(kind===2){const v=Number(text);if(!text||!Number.isFinite(v)||Number.isInteger(v)&&!Number.isSafeInteger(v)||(!external?String(v)!==text:!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(text)))fail('число');row.push(v)}
   else {if(text!=='0'&&text!=='1')fail('логическое значение');row.push(text==='1')}
  }rows.push(row);
 }
 if(p!==bytes.length)fail('лишние данные');
 return rows;
}
export async function makeBloodXLSX(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==XLSX_HASH)fail('контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail('импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 function writeFrame(input){
  if(!(input instanceof Uint8Array)||input.length<8||input.length>MAX)fail('лимит кадра');
  const cap=Math.min(25*MiB,2*input.length+8*MiB),p=e.blood_alloc(input.length,16)>>>0;
  if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+input.length,q+cap)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.rows_to_xlsx(p,input.length,q,cap);if(n<256||n>cap)fail('запись '+n);
   return new Uint8Array(e.memory.buffer,q,n).slice();
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}

 }
 return {read(input){const sheets=this.readAll(input);if(sheets.length!==1)fail('несколько листов');return sheets[0]},readAll(input){
  if(!(input instanceof Uint8Array)||input.length>8*MiB)fail('размер файла');
  const meta=openZip(input,{limit:24*MiB,maxEntries:32}),files=meta.entries;
  const canonical=files.length===parts.length&&parts.every(n=>files.some(f=>f.name===n&&!f.directory));
  const external=canonical?null:externalPackage(input);
  const multi=!!external&&external.sheets.length>1;
  const size=multi?files.filter(f=>/^xl\/worksheets\/sheet\d+\.xml$/.test(f.name)).reduce((n,f)=>n+f.size,0):files.find(f=>f.name===parts[4]).size;
  const cap=external?.hasSST?15*MiB:Math.min(15*MiB,size+2*MiB),p=e.blood_alloc(input.length,16)>>>0;
  if(!p)fail('память');let q=0;
  try{
   q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+input.length,q+cap)>e.memory.buffer.byteLength)fail('память');
   new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=multi?e.xlsx_external_multi_to_rows(p,input.length,q,cap,external.hasSST?1:0,external.sheets.length):external?e.xlsx_external_to_rows(p,input.length,q,cap,external.hasSST?1:0):e.xlsx_to_rows(p,input.length,q,cap);if(n<8||n>cap)fail('непроверенный XLSX');
   const frame=new Uint8Array(e.memory.buffer,q,n).slice();
   function externalFrame(sheet,bytes){
    if(bytes.length<12)fail('кадр листа');
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),count=d.getUint32(bytes.length-4,true);
    const rows=decodeXlsxFrame(bytes.subarray(0,bytes.length-4),true),{formulas,...dimensions}=verifyExternal(sheet,rows);
    if(formulas!==count)fail('число формул');return {name:sheet.name,rows,formulas,dimensions};
   }
   if(!multi){
    if(external)return [externalFrame(external.sheets[0],frame)];
    const rows=decodeXlsxFrame(frame),dimensions=verifyXLSX(input,rows);return [{name:'Sheet1',rows,formulas:0,dimensions}];
   }
   const d=new DataView(frame.buffer,frame.byteOffset,frame.byteLength),count=d.getUint32(0,true);
   if(count!==external.sheets.length)fail('число листов');let pos=4,total=0;const byNumber=[];
   for(let i=1;i<=count;i++){
    if(pos+4>n)fail('границы листа');const len=d.getUint32(pos,true);pos+=4;
    if(len<12||len>n-pos)fail('размер листа');
    const sheet=external.sheets.find(p=>p.number===i),result=externalFrame(sheet,frame.subarray(pos,pos+len));pos+=len;
    total+=result.dimensions.rows*result.dimensions.cols;if(total>250000)fail('лимит всей книги');byNumber[i]=result;
   }
   if(pos!==n)fail('лишние данные книги');return external.sheets.map(sheet=>byNumber[sheet.number]);
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
 },write(rows){return writeFrame(frameXlsx(rows))},writeVerifiedFrame(input,rows){
  // Keep the old writer restrictions, even when the frame comes from native JSON.
  checkXlsxRows(rows);checkFrameFirstRow(input,rows);const bytes=writeFrame(input);verifyXLSX(bytes,rows);return bytes;
 },get heapBytes(){return e.memory.buffer.byteLength}};
}
// Independent ZIP/CRC validation and deterministic XML verification.
// The four OPC parts are fixed; the worksheet is checked token by token
// against the source values without invoking SheetJS or creating a second
// full workbook. This also verifies no formulas, external links, or extras.
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const fixed={
 '[Content_Types].xml':declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':declaration+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
};
const column=n=>{let s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s};
const escapeText=s=>s.replace(/[&<>\r]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\r':'&#13;'})[c]);
export function verifyXLSX(bytes,rows){
 const files=unpackZip(bytes,{limit:32*MiB,maxEntries:5});
 if(files.length!==parts.length||parts.some(n=>!files.some(f=>f.name===n)))fail('неожиданный пакет XLSX');
 const dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
 for(const f of files){if(Object.hasOwn(fixed,f.name)&&dec.decode(f.bytes)!==fixed[f.name])fail('изменена служебная структура XLSX')}
 const xml=dec.decode(files.find(f=>f.name==='xl/worksheets/sheet1.xml').bytes),n=rows.length,m=rows.reduce((a,r)=>Math.max(a,r.length),0),letters=Array.from({length:m},(_,i)=>column(i+1));
 let p=0,count=0;
 const take=s=>{if(!xml.startsWith(s,p))fail('изменена XML-структура или значение ячейки');p+=s.length};
 take(declaration+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1'+(n>1||m>1?':'+letters[m-1]+n:'')+'"/><sheetData>');
 for(let y=0;y<n;y++){
  take('<row r="'+(y+1)+'">');
  for(let x=0;x<rows[y].length;x++){
   const v=rows[y][x];if(v===null)continue;count++;
   take('<c r="'+letters[x]+(y+1)+'"');
   if(typeof v==='string'){take(' t="inlineStr"><is><t xml:space="preserve">');take(escapeText(v));take('</t></is></c>')}
   else if(typeof v==='boolean'){take(' t="b"><v>');take(v?'1':'0');take('</v></c>')}
   else if(typeof v==='number'){take(' t="n"><v>');take(String(v));take('</v></c>')}
   else fail('тип');
  }
  take('</row>');
 }
 take('</sheetData></worksheet>');if(p!==xml.length)fail('лишние XML-данные');
 return {rows:n,cols:m,cells:count};
}
export async function loadBloodXLSX(){
 try{const r=await fetch(new URL('./xlsx.wasm?v=0223',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodXLSX(await r.arrayBuffer())}catch{return null}
}
