import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodXLSX} from '../blood-lab/xlsx/core.mjs';
import {convertData} from '../data-core.js';
import {unpackZip,packZip} from '../zip-core.js?v=0219';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const c=await makeBloodXLSX(await fs.readFile(new URL('../blood-lab/xlsx/xlsx.wasm',import.meta.url)));
const encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
function multi(tables,bookSST=false){const w=X.utils.book_new();for(const [name,rows] of tables)X.utils.book_append_sheet(w,X.utils.aoa_to_sheet(rows),name);return new Uint8Array(X.write(w,{type:'array',bookType:'xlsx',compression:true,bookSST}))}
function edit(b,path,fn){return packZip(unpackZip(b).map(f=>f.name===path?{...f,bytes:encode(fn(decode(f.bytes)))}:f))}
const wb='xl/workbook.xml',rels='xl/_rels/workbook.xml.rels',sheet2='xl/worksheets/sheet2.xml';
const tables=[['Склад',[['00123','совпадает',123,true],[],['данные','😀',1.25,false]]],['Second',[['совпадает','a & < >','  space  '],['строка\nвторая',null,-2]]],['Третий',[['same',1e-14,true]]]];
async function compare(input,target='JSON',native=true){const args={input,type:'XLSX',name:'book.xlsx',target};const old=await convertData(args),got=await convertData({...args,xlsxReader:c});assert.equal(got.length,old.length);for(let i=0;i<got.length;i++){assert.equal(got[i].name,old[i].name);assert.deepEqual(got[i].bytes,old[i].bytes);assert.equal(got[i].metadata.reader,native?'blood-xlsx':undefined)}return got}
for(const shared of [false,true])test('multi workbook direct/shared strings, names and all output files',async()=>{
 const b=multi(tables,shared),r=c.readAll(b);assert.deepEqual(r.map(s=>s.name),tables.map(t=>t[0]));assert.equal(r.length,3);assert.throws(()=>c.read(b));
 for(const t of ['JSON','CSV','TSV'])await compare(b,t)
});
test('reordered workbook sheets follow relationship order, not file path',async()=>{
 let b=multi(tables,true);b=edit(b,wb,s=>s.replace(/<sheets>(.*?)<\/sheets>/,(_,a)=>'<sheets>'+a.match(/<sheet [^>]+\/>/g).reverse().join('')+'</sheets>'));
 assert.deepEqual(c.readAll(b).map(s=>s.name),tables.map(t=>t[0]).reverse());await compare(b);
});
test('20 sheets and aggregate rectangular cell limits',async()=>{
 const b=multi(Array.from({length:20},(_,i)=>['Page '+(i+1),[[i,'same']]]),true);assert.equal(c.readAll(b).length,20);await compare(b);
 const more=multi(Array.from({length:21},(_,i)=>['Page '+(i+1),[[i]]]),true);assert.throws(()=>c.readAll(more));
 let huge=multi([['A',[[1]]],['B',[[2]]]]);huge=edit(huge,'xl/worksheets/sheet1.xml',s=>s.replace('ref="A1"','ref="A1:E40000"'));huge=edit(huge,sheet2,s=>s.replace('ref="A1"','ref="A1:E40000"'));assert.throws(()=>c.readAll(huge));
});
test('second worksheet validation and route integrity are all-or-nothing',async()=>{
 const b=multi(tables,true);
 for(const [path,f] of [
 [sheet2,s=>s.replace('r="B1"','r="A1"')],[sheet2,s=>s.replace('<v>','<f t="shared" si="0">1</f><v>')],[sheet2,s=>s.replace('r="B1"','r="B1" s="1"')],
 [wb,s=>s.replace('sheetId="2"','sheetId="1"')],[wb,s=>s.replace('name="Second"','name="Склад"')],[wb,s=>s.replace('r:id="rId2"','r:id="rId1"')],
 [rels,s=>s.replace('worksheets/sheet2.xml','worksheets/sheet1.xml')],[rels,s=>s.replace('worksheets/sheet2.xml','worksheets/sheet4.xml')],
 [wb,s=>s.replace('name="Second"','name="Second" state="hidden"')],
 ['[Content_Types].xml',s=>s.replace('/xl/worksheets/sheet2.xml','/xl/worksheets/sheet4.xml')]
 ])assert.throws(()=>c.readAll(edit(b,path,f)),path+' '+String(f));
 // An invalid style in the second sheet remains fully on the previous reader, even if a
 // first sheet could have been read natively.
 let styled=edit(b,sheet2,s=>s.replace('r="B1"','r="B1" s="999"'));await compare(styled,'JSON',false);
});
test('random multi workbooks, all typed values exact against old reader',async()=>{
 let seed=873124;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0},vals=['abc','001','😀','часы','a,b','"&<>','a\nb',' ',0,1.5,-1000,true,false,null];
 for(let i=0;i<60;i++){let data=Array.from({length:2+rand()%5},(_,j)=>{const rows=Array.from({length:2+rand()%12},()=>Array.from({length:2+rand()%8},()=>vals[rand()%vals.length]));rows[0][0]='head';rows.at(-1)[0]='end';return ['Sheet '+j,rows]});await compare(multi(data,!!(i%2)))}
});
test('literal leading zeros remain text; displayed numeric mask is not coerced',async()=>{
 const b=multi([['A',[['00123',123]]],['B',[[true,1]]]],true),[plain]=await compare(b);assert.deepEqual(JSON.parse(decode(plain.bytes)),[['00123',123]]);
 const w=X.utils.book_new(),a=X.utils.aoa_to_sheet([['00123',123]]);a.B1.z='00000';X.utils.book_append_sheet(w,a,'A');X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([[true,1]]),'B');
 const styled=new Uint8Array(X.write(w,{type:'array',bookType:'xlsx',compression:true}));const [native]=await compare(styled,'JSON',true);assert.deepEqual(JSON.parse(decode(native.bytes)),[['00123',123]]);
});
for(const date1904 of [false,true])test('date system '+(date1904?'1904':'1900')+' stays values-only on native path',async()=>{
 const serial=date1904?43830:45292,w=X.utils.book_new();w.Workbook={WBProps:{date1904}};const a=X.utils.aoa_to_sheet([['literal','date','formula'],['00123',serial,3]]);a.B2.z='yyyy-mm-dd';a.C2.f='1+2';X.utils.book_append_sheet(w,a,'Dates');X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([[false]]),'Other');
 const b=new Uint8Array(X.write(w,{type:'array',bookType:'xlsx',compression:true})),[r]=await compare(b,'JSON',true);assert.deepEqual(JSON.parse(decode(r.bytes)),[['literal','date','formula'],['00123',serial,3]]);assert.match(r.metadata.note,/формул: 1/);
});
test('actual worker emits one file per native sheet and retains order',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
 await import('../data-worker.js?v=multi0212');const input=multi([['A',Array.from({length:8000},(_,i)=>['row '+i,'001',i])],['B',Array.from({length:5000},(_,i)=>['row '+i,'001',i])]],true);assert(input.length>=32768);
 await self.onmessage({data:{input:input.buffer,type:'XLSX',target:'JSON',name:'book.xlsx'}});assert.deepEqual(result.results.map(r=>r.name),['book-1-A.json','book-2-B.json']);assert(result.results.every(r=>r.metadata.reader==='blood-xlsx'));assert.deepEqual(result.results.map(r=>JSON.parse(decode(r.bytes)).length),[8000,5000]);
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
