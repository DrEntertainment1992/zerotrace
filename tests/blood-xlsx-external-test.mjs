import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodXLSX} from '../blood-lab/xlsx/core.mjs';
import {convertData} from '../data-core.js';
import {unpackZip,packZip} from '../zip-core.js?v=0217';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const c=await makeBloodXLSX(await fs.readFile(new URL('../blood-lab/xlsx/xlsx.wasm',import.meta.url)));
const encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
function book(rows,bookSST=false,name='Таблица'){const w=X.utils.book_new();X.utils.book_append_sheet(w,X.utils.aoa_to_sheet(rows),name);return new Uint8Array(X.write(w,{type:'array',bookType:'xlsx',compression:true,bookSST}))}
function edit(b,path,fn){return packZip(unpackZip(b).map(f=>f.name===path?{...f,bytes:encode(fn(decode(f.bytes)))}:f))}
const sheet='xl/worksheets/sheet1.xml',wb='xl/workbook.xml',rels='xl/_rels/workbook.xml.rels',sst='xl/sharedStrings.xml';
for(const shared of [false,true])test('ordinary external '+(shared?'shared':'direct')+' strings, sparse rows, unicode and scalars',async()=>{
 const rows=[['строка','код','число','булево','строка 2'],['漢字 😀','000123',1e-14,true,'a & < > "'],[],[null,'  space  ',-12.56,false,'a\nb'],['same','same',0,null,'001']];
 const b=book(rows,shared),r=c.read(b);assert.equal(r.name,'Таблица');
 for(const target of ['JSON','CSV','TSV']){const args={input:b,type:'XLSX',name:'external.xlsx',target};const [old]=await convertData(args),[native]=await convertData({...args,xlsxReader:c});assert.equal(native.metadata.reader,'blood-xlsx');assert.deepEqual(native.bytes,old.bytes)}
});
test('native external random differential 80 books, direct/shared strings',async()=>{
 let seed=873124;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0},vals=['abc','001','😀','часы','a,b','"&<>','a\nb',' ',0,1.5,-1000,true,false,null];
 for(let i=0;i<80;i++){const rows=Array.from({length:2+rand()%18},()=>Array.from({length:2+rand()%12},()=>vals[rand()%vals.length]));rows[0][0]='head';rows.at(-1)[0]='end';const input=book(rows,!!(i%2)),args={input,type:'XLSX',target:'JSON',name:'test.xlsx'};const [old]=await convertData(args),[native]=await convertData({...args,xlsxReader:c});assert.equal(native.metadata.reader,'blood-xlsx');assert.deepEqual(native.bytes,old.bytes)}
});
test('standard spans, inlineStr and exponent notation',()=>{
 let b=book([['abc',' x ',1.5,true],[],['bye','abc',123,false]],true);
 b=edit(b,wb,s=>s.replace('<workbookPr','<fileVersion appName="xl"/><workbookPr'));
 b=edit(b,sheet,s=>s.replaceAll(/<row r="(\d+)">/g,'<row r="$1" spans="1:4">').replace('<v>123</v>','<v>1.23E+2</v>'));
 assert.deepEqual(c.read(b).rows,[['abc',' x ',1.5,true],[null,null,null,null],['bye','abc',123,false]]);
 let a=book([['a',' x ',1.5,true]]);
 a=edit(a,sheet,s=>s.replace('t="str"><v>a</v>','t="inlineStr"><is><t>a</t></is>').replace('t="str"><v xml:space="preserve"> x </v>','t="inlineStr"><is><t xml:space="preserve"> x </t></is>'));
 assert.deepEqual(c.read(a).rows,[['a',' x ',1.5,true]]);
});
test('native external rejects malformed values, formulas, styles, rich strings, merges, forged paths and unknown XML',()=>{
 const b=book([['a','b',3,true],['a','b',4,false]],true);
 for(const [path,fn] of [
 [sheet,s=>s.replace('<v>3','<f t="array" ref="C1:C1">1+2</f><v>3')],[sheet,s=>s.replace('r="C1"','r="C1" s="1"')],[sheet,s=>s.replace('<v>3</v>','<v>NaN</v>')],
 [sheet,s=>s.replace('r="B1"','r="A1"')],[sheet,s=>s.replace('<v>0</v>','<v>100000</v>')],[sheet,s=>s.replace('<v>1</v>','<v>-1</v>')],
 [sheet,s=>s.replace('</sheetData>','</sheetData><mergeCells><mergeCell ref="A1:B1"/></mergeCells>')],
 [sheet,s=>s.replace('A1:D2','A1:ZZ99999')],[sheet,s=>s.replace('r="2"','r="1"')],
 [sheet,s=>s.replace('t="s"','t="e"')],
 [sst,s=>s.replace('<si><t>a</t></si>','<si><r><t>a</t></r></si>')],[sst,s=>s.replace('>a</t>','>&bad;</t>')],
 [sst,s=>s.replace('>a</t>','>_x000D_</t>')],[sst,s=>s.replace('>a</t>','>&#0;</t>')],
 [rels,s=>s.replace('worksheets/sheet1.xml','https://invalid.example/path')],
 [rels,s=>s.replace('Target="worksheets/sheet1.xml"','Target="worksheets/sheet1.xml" TargetMode="External"')],
 [wb,s=>s.replace('r:id="rId1"','r:id="rId2"')],[wb,s=>s.replace('</sheets>','<sheet name="fake" sheetId="2" r:id="rId1"/></sheets>')],
 [wb,s=>s.replace('xmlns:r="http','xmlns:r="https')],
 [wb,s=>s.replace('<workbookPr','<!DOCTYPE x><workbookPr')]
 ])assert.throws(()=>c.read(edit(b,path,fn)),path+' '+String(fn));
});
test('styled and multiple sheets retain values and formula count',async()=>{
 const w=X.utils.book_new(),ws=X.utils.aoa_to_sheet([['date',1],['formula',42]]);ws.B1.z='yyyy-mm-dd';ws.B2.f='40+2';X.utils.book_append_sheet(w,ws,'A');X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([[false]]),'B');
 const input=new Uint8Array(X.write(w,{type:'array',bookType:'xlsx',compression:true}));const args={input,type:'XLSX',target:'JSON',name:'external.xlsx'};const got=await convertData({...args,xlsxReader:c}),ref=await convertData(args);assert.equal(got.length,2);for(let i=0;i<got.length;i++){assert.deepEqual(got[i].bytes,ref[i].bytes);assert.equal(got[i].metadata.reader,'blood-xlsx')};assert.match(got[0].metadata.note,/формул: 1/);
});
test('native external actual worker reading shared strings and writing JSON',async()=>{
 const originalFetch=globalThis.fetch,originalSelf=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
 await import('../data-worker.js?v=external0211');const input=book(Array.from({length:12000},(_,i)=>['строка '+i,'000123',i]),true);assert(input.length>=32768);
 await self.onmessage({data:{input:input.buffer,type:'XLSX',target:'JSON',name:'data.xlsx'}});assert.equal(result.results[0].metadata.reader,'blood-xlsx');assert.equal(JSON.parse(decode(result.results[0].bytes)).length,12000);
 }finally{globalThis.fetch=originalFetch;globalThis.self=originalSelf}
});
