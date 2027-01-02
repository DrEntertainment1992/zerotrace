import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodXLSX,verifyXLSX,frameXlsx} from '../blood-lab/xlsx/core.mjs';
import {makeBloodCSV} from '../blood-lab/csv/core.mjs';
import {convertData} from '../data-core.js';
import {unpackZip,packZip} from '../zip-core.js?v=0222';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const binary=await fs.readFile(new URL('../blood-lab/xlsx/xlsx.wasm',import.meta.url)),c=await makeBloodXLSX(binary),csv=await makeBloodCSV(await fs.readFile(new URL('../blood-lab/csv/csv.wasm',import.meta.url))),encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
function expected(rows){const w=Math.max(...rows.map(r=>r.length));return rows.map(r=>Array.from({length:w},(_,i)=>r[i]??null))}
test('actual native ZIP XLSX WASM no imports and hash gate',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);const bad=binary.slice();bad[0]^=1;await assert.rejects(makeBloodXLSX(bad),/контрольная сумма/)});
test('native typed values, Unicode, leading zeros, formula as text, escaped XML, nulls and blanks',async()=>{
 const rows=[['имя','код','число','булево','формула'],['😀','000123',-2.25,true,'=WEBSERVICE(1)'],[' a &<> ','',null,false,'@text'],[],['x\rY','a\nb',1e-300,9007199254740991,1.2345678901234567]];
 const b=c.write(rows),v=verifyXLSX(b,rows);assert.equal(v.cells,19);
 const [j]=await convertData({input:b,type:'XLSX',target:'JSON',name:'book.xlsx'});assert.deepEqual(JSON.parse(decode(j.bytes)),expected(rows));
 const wb=X.read(b,{type:'array',cellFormula:true});assert.equal(wb.Sheets.Sheet1.E2.t,'s');assert.equal(wb.Sheets.Sheet1.E2.f,undefined);
});
test('CRLF is preserved explicitly as XML character reference',()=>{
 const rows=[['\r\n A','\t x','']];const b=c.write(rows);verifyXLSX(b,rows);
 const xml=decode(unpackZip(b).find(f=>f.name==='xl/worksheets/sheet1.xml').bytes);assert.match(xml,/&#13;\n A/);
});
test('512 columns and ragged/null-only rows retain geometry',()=>{
 const rows=[Array.from({length:512},(_,i)=>i),[],[null]];const b=c.write(rows);assert.deepEqual(verifyXLSX(b,rows),{rows:3,cols:512,cells:512});
 assert.match(decode(unpackZip(b).find(f=>f.name.endsWith('sheet1.xml')).bytes),/A1:SR3/);
});
test('deterministic package, exact five parts and no metadata',()=>{
 const rows=[['x',1]];const a=c.write(rows),b=c.write(rows);assert.deepEqual(a,b);assert.equal(unpackZip(a).length,5);
});
test('reject unsupported XML characters, escapes, malformed Unicode and shape',()=>{
 for(const rows of [[],[[]],[['\u0000']], [['literal _x000d_']], [['\ud800']],[['\uffff']],[['x'.repeat(32768)]],[Array(513).fill('a')],[[Infinity]],[[9007199254740992]]])assert.throws(()=>frameXlsx(rows));
});
test('independent verifier detects cell type/value, extra formula, tampered relationships, added files and corrupted ZIP',()=>{
 const rows=[['a',1,true,null]],b=c.write(rows),entries=unpackZip(b);
 for(const [name,rewrite] of [['xl/worksheets/sheet1.xml',s=>s.replace('>a</t>','>b</t>')],['xl/worksheets/sheet1.xml',s=>s.replace('t="n"','t="b"')],['xl/worksheets/sheet1.xml',s=>s.replace('<v>1','<f>1</f><v>1')],['xl/_rels/workbook.xml.rels',s=>s.replace('worksheets/sheet1.xml','https://example.invalid/path')]]){
  const files=entries.map(f=>f.name===name?{name,bytes:encode(rewrite(decode(f.bytes)))}:f);assert.throws(()=>verifyXLSX(packZip(files),rows))
 }
 assert.throws(()=>verifyXLSX(packZip([...entries,{name:'evil.xml',bytes:encode('x')}]),rows));const bad=b.slice();bad[40]^=1;assert.throws(()=>verifyXLSX(bad,rows));
});
for(const [type,sep] of [['CSV',';'],['TSV','\t']])test(type+' to XLSX native end-to-end including non-ASCII and formula text',async()=>{
 const input=encode('имя'+sep+'код'+sep+'заметка\r\n"Анна 😀"'+sep+'00123'+sep+'"=1+2"\r\n'),args={input,type,target:'XLSX',name:'данные.'+type.toLowerCase()};
 const [r]=await convertData({...args,csvCodec:csv,xlsxCodec:c});assert.equal(r.metadata.engine,'blood-xlsx');assert.equal(r.metadata.writer,'blood-xlsx');
 const [v]=await convertData({input:r.bytes,type:'XLSX',target:'JSON',name:'a.xlsx'});assert.deepEqual(JSON.parse(decode(v.bytes)),[['имя','код','заметка'],['Анна 😀','00123','=1+2']]);
});
test('JSON array/object native XLSX preserving scalar types',async()=>{
 const input=encode('[{"a":1,"b":true},{"a":2,"c":"007"}]'),[r]=await convertData({input,type:'JSON',target:'XLSX',name:'data.json',xlsxCodec:c});
 assert.equal(r.metadata.writer,'blood-xlsx');const [j]=await convertData({input:r.bytes,type:'XLSX',target:'JSON',name:'a.xlsx'});assert.deepEqual(JSON.parse(decode(j.bytes)),[['a','b','c'],[1,true,null],[2,null,'007']]);
});
test('native trap/unsupported special XML fallbacks and existing maximum cell length',async()=>{
 const args={input:encode('[["literal _x000d_"]]'),type:'JSON',target:'XLSX',name:'data.json'},[r]=await convertData({...args,xlsxCodec:c}),[old]=await convertData(args);assert.deepEqual(r.bytes,old.bytes);assert.equal(r.metadata.writer,undefined);
 const [r2]=await convertData({...args,xlsxCodec:{write(){throw Error('trap')}}});assert.deepEqual(r2.bytes,old.bytes);
 await assert.rejects(convertData({...args,input:encode(JSON.stringify([['x'.repeat(32768)]])),xlsxCodec:c}),/32 767/);
});
test('worker entrypoint produces native XLSX for real input and small fallback',async()=>{
 const originalFetch=globalThis.fetch,originalSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
  await import('../data-worker.js?v=0222');
  const input=encode('имя;код\r\n'+'строка;000123\r\n'.repeat(2500));
  await self.onmessage({data:{input:input.buffer,type:'CSV',target:'XLSX',name:'data.csv'}});assert.equal(result.results[0].metadata.writer,'blood-xlsx');
  await self.onmessage({data:{input:encode('[[1]]').buffer,type:'JSON',target:'XLSX',name:'tiny.json'}});assert.equal(result.results[0].metadata.writer,undefined);
 }finally{globalThis.fetch=originalFetch;globalThis.self=originalSelf}
});
