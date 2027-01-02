import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodXLSX,decodeXlsxFrame,verifyXLSX} from '../blood-lab/xlsx/core.mjs';
import {makeBloodCSV} from '../blood-lab/csv/core.mjs';
import {convertData} from '../data-core.js';
import {unpackZip,packZip} from '../zip-core.js?v=0225';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const binary=await fs.readFile(new URL('../blood-lab/xlsx/xlsx.wasm',import.meta.url)),c=await makeBloodXLSX(binary),csv=await makeBloodCSV(await fs.readFile(new URL('../blood-lab/csv/csv.wasm',import.meta.url))),encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
function padded(rows){const w=Math.max(...rows.map(r=>r.length));return rows.map(r=>Array.from({length:w},(_,i)=>r[i]??null))}
test('native read/write exact typed Unicode, numbers, booleans, nulls and literal formulas',()=>{
 const rows=[['имя','код','число','булево','формула'],['😀','000123',-2.25,true,'=WEBSERVICE(1)'],[' a &<> ','',null,false,'@text'],[],['x\rY','a\r\nb',1e-300,9007199254740991,1.2345678901234567]];
 const b=c.write(rows),r=c.read(b);assert.deepEqual(r.rows,padded(rows));assert.equal(r.name,'Sheet1');assert.equal(r.formulas,0);assert.deepEqual(r.dimensions,verifyXLSX(b,rows));
});
test('native reader handles A1 only, 512 cols and all-null/ragged rows',()=>{
 for(const rows of [[['']],[[null]],[[],[null,null]], [Array.from({length:512},(_,i)=>i),[],[null]]])assert.deepEqual(c.read(c.write(rows)).rows,padded(rows));
});
test('native reader exact differential random typed workbooks',()=>{
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const cells=['','001','😀','часы','a,b','"&<>','a\r\nb','\ufeff','\u2028',0,1.5,-1000,true,false,null];
 for(let i=0;i<100;i++){const rows=Array.from({length:1+rand()%18},()=>Array.from({length:1+rand()%12},()=>cells[rand()%cells.length]));assert.deepEqual(c.read(c.write(rows)).rows,padded(rows))}
});
test('reader rejects changed OPC, extra entries, duplicate refs, new formulas, noncanonical escaping and bounds',()=>{
 const b=c.write([['a',1],[false,'b']]),entries=unpackZip(b);
 for(const [name,rewrite] of [
 ['xl/worksheets/sheet1.xml',s=>s.replace('r="B1"','r="A1"')],
 ['xl/worksheets/sheet1.xml',s=>s.replace('<v>1','<f>1</f><v>1')],
 ['xl/worksheets/sheet1.xml',s=>s.replace('>a</t>','>&#97;</t>')],
 ['xl/worksheets/sheet1.xml',s=>s.replace('A1:B2','A1:ZZ99999')],
 ['xl/worksheets/sheet1.xml',s=>s.replace('r="2"','r="1"')],
 ['xl/workbook.xml',s=>s.replace('Sheet1','Else')],
 ['xl/_rels/workbook.xml.rels',s=>s.replace('worksheets/sheet1.xml','https://example.invalid/path')]
 ])assert.throws(()=>c.read(packZip(entries.map(f=>f.name===name?{name,bytes:encode(rewrite(decode(f.bytes)))}:f))));
 assert.throws(()=>c.read(packZip([...entries,{name:'evil.xml',bytes:encode('x')}])));const bad=b.slice();bad[40]^=1;assert.throws(()=>c.read(bad));
});
test('typed frame rejects invalid bounds, bool, numbers and malformed UTF8',()=>{
 for(const v of [[],[1,0,0,0,1,0,0,0,1,0,0,0,3,1,0,0,0,50],[1,0,0,0,1,0,0,0,1,0,0,0,2,2,0,0,0,48,49],[1,0,0,0,1,0,0,0,1,0,0,0,1,1,0,0,0,255],[1,0,0,0,1,0,0,0,1,0,0,0,0,1,0,0,0,0]])assert.throws(()=>decodeXlsxFrame(Uint8Array.from(v)));
});
for(const target of ['JSON','CSV','TSV'])test('ordinary XLSX → '+target+' native reader and optional native delimited writer',async()=>{
 const rows=[['код','сумма','bool'],['00123',7,false],[null,1.5,true]],input=c.write(rows),args={input,type:'XLSX',target,name:'native.xlsx'};
 const [r]=await convertData({...args,xlsxReader:c,csvCodec:csv}),[ref]=await convertData(args);
 assert.equal(r.metadata.reader,'blood-xlsx');assert.equal(r.metadata.engine,'blood-xlsx-read');assert.deepEqual(r.bytes,ref.bytes);
 if(target!=='JSON')assert.equal(r.metadata.writer,'blood-csv');
});
test('reader does not bypass formula guard on output',async()=>{
 const input=c.write([['=WEBSERVICE(1)']]);await assert.rejects(convertData({input,type:'XLSX',target:'CSV',name:'native.xlsx',xlsxReader:c,csvCodec:csv}),/формула/);
 const [r]=await convertData({input,type:'XLSX',target:'JSON',name:'native.xlsx',xlsxReader:c});assert.deepEqual(JSON.parse(decode(r.bytes)),[['=WEBSERVICE(1)']]);
});
test('ordinary external/multi-sheet/cached formulas use native path with no loss',async()=>{
 const wb=X.utils.book_new();const ws=X.utils.aoa_to_sheet([['0001',3]]);ws.B1={t:'n',v:3,f:'1+2'};
 X.utils.book_append_sheet(wb,ws,'A');X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([[false,null,'x']]),'B');
 const input=X.write(wb,{type:'array',bookType:'xlsx'}),args={input,type:'XLSX',target:'JSON',name:'external.xlsx'};
 assert.throws(()=>c.read(new Uint8Array(input)));const got=await convertData({...args,xlsxReader:c}),ref=await convertData(args);
 assert.equal(got.length,2);for(let i=0;i<got.length;i++){assert.deepEqual(got[i].bytes,ref[i].bytes);assert.equal(got[i].metadata.reader,'blood-xlsx')}assert.match(got[0].metadata.note,/формул: 1/);
});
test('actual worker reads native XLSX and then uses native TSV writer',async()=>{
 const originalFetch=globalThis.fetch,originalSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
  await import('../data-worker.js?v=0225');
  const input=c.write(Array.from({length:12000},(_,i)=>['строка '+i,'000123',i]));assert(input.length>=32768);
  await self.onmessage({data:{input:input.buffer,type:'XLSX',target:'TSV',name:'data.xlsx'}});assert.equal(result.results[0].metadata.reader,'blood-xlsx');assert.equal(result.results[0].metadata.writer,'blood-csv');
 }finally{globalThis.fetch=originalFetch;globalThis.self=originalSelf}
});
