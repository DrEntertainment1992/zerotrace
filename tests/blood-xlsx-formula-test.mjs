import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodXLSX} from '../blood-lab/xlsx/core.mjs';
import {convertData} from '../data-core.js';
import {unpackZip,packZip} from '../zip-core.js?v=0224';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const c=await makeBloodXLSX(await fs.readFile(new URL('../blood-lab/xlsx/xlsx.wasm',import.meta.url)));
const encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
const sh='xl/worksheets/sheet1.xml',styles='xl/styles.xml';
function edit(b,path,fn){return packZip(unpackZip(b).map(f=>f.name===path?{...f,bytes:encode(fn(decode(f.bytes)))}:f))}
function workbook(a,multi=false){const w=X.utils.book_new();X.utils.book_append_sheet(w,a,'First');if(multi)X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['0001',9]]),'Other');return new Uint8Array(X.write(w,{type:'array',bookType:'xlsx',compression:true}))}
const args=input=>({input,type:'XLSX',name:'book.xlsx',target:'JSON'});
async function compare(input,native=true){const a=await convertData(args(input)),b=await convertData({...args(input),xlsxReader:c});assert.equal(b.length,a.length);for(let i=0;i<b.length;i++){assert.deepEqual(a[i].bytes,b[i].bytes);assert.equal(b[i].metadata.reader,native?'blood-xlsx':undefined);const f=a[i].metadata.note.match(/формул: (\d+)/)?.[1];assert.equal(b[i].metadata.note.match(/формул: (\d+)/)?.[1],f)}return b}
test('plain cached scalar formulas, no evaluation, exact numeric boolean string values',async()=>{
 const a=X.utils.aoa_to_sheet([[777,true,'cached & < >','00123',123],[-2.5,false,'0012','literal',45292]]);a.A1.f='1+2';a.B1.f='FALSE()';a.C1.f='"different"';a.D1.f='"00123"';a.E1.z='00000';a.A2.f='10/0';a.B2.f='TRUE()';a.C2.f='IF(A1>0,"0012","bad")';a.E2.z='yyyy-mm-dd';
 const b=workbook(a,true),s=c.readAll(b);assert.deepEqual(s.map(x=>x.formulas),[7,0]);assert.deepEqual(s[0].rows,[[777,true,'cached & < >','00123',123],[-2.5,false,'0012','literal',45292]]);await compare(b);
});
test('native cached text is still subject to CSV formula injection guard',async()=>{
 const a=X.utils.aoa_to_sheet([['=danger']]);a.A1.f='"=danger"';const input=workbook(a);assert.deepEqual(c.read(input).rows,[['=danger']]);await assert.rejects(convertData({...args(input),target:'CSV',xlsxReader:c}),/формула/);
});
test('no-cache and empty numeric cache refused on BOTH paths (previous null-loss regression)',async()=>{
 const a=X.utils.aoa_to_sheet([[3]]);a.A1.f='1+2';const b=workbook(a);
 for(const rewrite of [s=>s.replace('<v>3</v>',''),s=>s.replace('<v>3</v>','<v></v>'),s=>s.replace('<v>3</v>','<v/>'),s=>s.replace('<v>3</v>','<v> </v>')]){
  const input=edit(b,sh,rewrite);assert.throws(()=>c.read(input));for(const native of [null,c])await assert.rejects(convertData({...args(input),xlsxReader:native}),/без сохранённого результата/);
 }
});
test('cached explicit empty text is valid, falls back without coercion',async()=>{
 const a=X.utils.aoa_to_sheet([[3]]);a.A1.f='""';const b=workbook(a);const input=edit(b,sh,s=>s.replace('r="A1"','r="A1" t="str"').replace('<v>3</v>','<v></v>'));
 assert.throws(()=>c.read(input));const [r]=await compare(input,false);assert.deepEqual(JSON.parse(decode(r.bytes)),[['']]);
});
test('shared, array, special formula variants fallback; errors remain errors',async()=>{
 const a=X.utils.aoa_to_sheet([[3,5]]);a.A1.f='1+2';a.B1.f='3+2';const b=workbook(a,true);
 for(const f of [s=>s.replace('<f>1+2</f>','<f t="array" ref="A1:A1">1+2</f>'),s=>s.replace('<f>1+2</f>','<f t="shared" si="0" ref="A1:A1">1+2</f>'),s=>s.replace('<f>1+2</f>','<f ca="1">1+2</f>')]){const input=edit(b,sh,f);assert.throws(()=>c.readAll(input));await compare(input,false)}
 const e=edit(b,sh,s=>s.replace('r="A1"','r="A1" t="e"').replace('<v>3</v>','<v>#DIV/0!</v>'));assert.throws(()=>c.readAll(e));await assert.rejects(convertData({...args(e),xlsxReader:c}),/ошибку Excel/);
});
test('style indices checked against actual XF count, never alter numeric precision',async()=>{
 const a=X.utils.aoa_to_sheet([['00123',123,1.23456789012345]]);a.B1.z='00000';a.C1.z='0.00';const b=workbook(a);assert.deepEqual(c.read(b).rows,[['00123',123,1.23456789012345]]);
 for(const [path,f] of [[sh,s=>s.replace('s="1"','s="65535"')],[styles,s=>s.replace(/<cellXfs count="\d+"/,'<cellXfs count="99"')],[styles,s=>s.replace('<cellXfs','<fakeXfs').replace('</cellXfs>','</fakeXfs>')]])assert.throws(()=>c.read(edit(b,path,f)));
 await compare(b);
});
test('random cached numbers and booleans across 40 external styled books',async()=>{
 let seed=873124;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};
 for(let i=0;i<40;i++){const rows=Array.from({length:3+rand()%18},()=>[rand()%123456,!!(rand()%2),'000'+rand()%5000]);const a=X.utils.aoa_to_sheet(rows);for(let y=0;y<rows.length;y++){const n='A'+(y+1),b='B'+(y+1),s='C'+(y+1);a[n].z='000000';a[n].f='1+2';a[b].f='TRUE()';a[s].f='"different"'}const input=workbook(a,!!(i%2));const r=c.readAll(input);assert.equal(r[0].formulas,rows.length*3);await compare(input)}
});
test('worker native formula count and cached text/boolean output',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
 await import('../data-worker.js?v=formula0213');const a=X.utils.aoa_to_sheet(Array.from({length:8000},(_,i)=>['row '+i,'001',i,!!(i%2)]));for(let i=1;i<=8000;i++){a['C'+i].f='1+2';a['D'+i].f='TRUE()'}const input=workbook(a,true);assert(input.length>=32768);
 await self.onmessage({data:{input:input.buffer,type:'XLSX',target:'JSON',name:'book.xlsx'}});assert(result.results.every(r=>r.metadata.reader==='blood-xlsx'));assert.match(result.results[0].metadata.note,/формул: 16000/);assert.equal(JSON.parse(decode(result.results[0].bytes))[0][2],0);
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
