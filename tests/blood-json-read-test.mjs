import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodJSON,decodeJsonFrame,verifyJsonRows} from '../blood-lab/json/core.mjs';
import {makeBloodCSV} from '../blood-lab/csv/core.mjs';
import {makeBloodXLSX} from '../blood-lab/xlsx/core.mjs';
import {parseJSON,convertData,csvValue,serializeCSV} from '../data-core.js';
const c=await makeBloodJSON(await fs.readFile(new URL('../blood-lab/json/json.wasm',import.meta.url)));
const csv=await makeBloodCSV(await fs.readFile(new URL('../blood-lab/csv/csv.wasm',import.meta.url)));
const xlsx=await makeBloodXLSX(await fs.readFile(new URL('../blood-lab/xlsx/xlsx.wasm',import.meta.url)));
const enc=s=>new TextEncoder().encode(s),args=(s,target='CSV')=>({input:enc(s),type:'JSON',target,name:'test.json',csvCodec:csv,xlsxCodec:xlsx});
async function compare(s,target,engine){const a=args(s,target),[before]=await convertData(a),[after]=await convertData({...a,jsonReader:c});assert.deepEqual(after.bytes,before.bytes);assert.equal(after.metadata.engine,engine);return after}
test('native typed JSON arrays: Unicode, controls, numbers, booleans, null, ragged and BOM',()=>{
 for(const s of ['[]','[[],[]]','[["001",1,true,null,false],[],["😀","\\uFEFF","\\u0000","a\\r\\nb","\\\\","\\\""],[1e-300, -0, -1e-500, 9007199254740991, 0.12345678901234567]]','\uFEFF [[1,2],["Привет","中"]]', '[["\\ud83d\\ude00"],[1.0000000000000000001]]'])assert.deepEqual(c.read(enc(s)),parseJSON(s.replace(/^\uFEFF/,'')))
});
test('native sparse objects preserve union order, integer keys, null and prototype-looking keys',()=>{
 const s='[{"a":1,"2":"two","1":"one","__proto__":"safe","constructor":false},{"b":null,"01":"code","a":true},{"4294967294":"last","4294967295":"text"}]';
 assert.deepEqual(c.read(enc(s)),parseJSON(s));assert.equal({}.safe,undefined);
});
test('direct native CSV and TSV is byte-exact for array and same-schema records',async()=>{
 for(const s of ['[]','[[],[]]','[["001",1,true,null,false],[],["😀","\\uFEFF","a\\r\\nb","a,b","a\\tb","\\\""]]', '[{"a":"01","b":1,"c":true},{"a":"Привет","b":2,"c":null}]','[{},{}]']){
  for(const target of ['CSV','TSV']){const result=await compare(s,target,'blood-json-pipeline');assert.equal(result.metadata.reader,'blood-json');assert.equal(result.metadata.writer,'blood-json')}
 }
});
test('noncanonical numbers and heterogeneous records retain the old write route',async()=>{
 for(const s of ['[[1.00,-0,1e2,1e-400,-1e-400]]','[{"b":1,"2":"two","1":"one"},{"extra":true}]','[{"a":1},{"b":2,"a":3}]']){
  assert.deepEqual(c.read(enc(s)),parseJSON(s));await compare(s,'CSV','blood-csv-write');const x=await compare(s,'XLSX',s.includes('1.00')||s.includes('two')?'blood-xlsx':'blood-json-xlsx-pipeline');assert.equal(x.metadata.writer,'blood-xlsx');
 }
});
test('duplicate keys and unpaired surrogate text stay on old parser with identical bytes',async()=>{
 for(const s of ['[{"a":1,"a":2}]','[{"a":{"nested":true},"a":"ok"}]','[["\\ud800"]]','[{"\\u0061":1,"a":2}]']){
  assert.throws(()=>c.read(enc(s)));await compare(s,'JSON',undefined);
 }
});
test('invalid roots, nesting, bad UTF8, unsafe integers, nonfinite and formula strings do not bypass legacy guards',async()=>{
 for(const s of ['{}','[1]','[[],{}]','[[[1]]]','[[9007199254740992]]','[[1e400]]','[[01]]','[[1,]]','[[1]] true','[["\\uZZZZ"]]']){
  assert.throws(()=>c.read(enc(s)));await assert.rejects(convertData({...args(s),jsonReader:c}));
 }
 await assert.rejects(convertData({...args('[["=1+1"]]'),jsonReader:c}),/формула/);
 await assert.rejects(convertData({...args('[{"=1+1":"safe"}]'),jsonReader:c}),/формула/);
 await assert.rejects(convertData({...args(''),input:Uint8Array.of(91,91,34,255,34,93,93),jsonReader:c}),/UTF-8/);
});
test('typed frame rejects invalid tags, truncation, excessive dimensions and trailing bytes',()=>{
 for(const b of [[],[1,0,0,0,2],[0,0,0,0,0,0],[1,0,0,0,0,1,0,0,0,9],[1,0,0,0,0,1,0,0,0,3,255,255,255,255],[255,255,255,255,0],[1,0,0,0,0,1,0,0,0,4,1,0,0,0,120],[1,0,0,0,0,1,0,0,0,3,1,0,0,0,255]])assert.throws(()=>decodeJsonFrame(Uint8Array.from(b)));
 assert.throws(()=>verifyJsonRows([[0]],[[-0]]));assert.throws(()=>verifyJsonRows([['1']],[[1]]));assert.throws(()=>verifyJsonRows([[1,2]],[[1]]));
});
test('250000-cell/512-column/50000-row bounds and 8 MiB input cap',()=>{
 const over=JSON.stringify([Array(513).fill('a')]);assert.throws(()=>c.read(enc(over)));assert.throws(()=>c.writeDelimited(enc(over),','));
 assert.throws(()=>c.read(enc(JSON.stringify(Array.from({length:50001},()=>[])))));assert.throws(()=>c.read(new Uint8Array(8*1048576+1)));
 const s=JSON.stringify(Array.from({length:500},()=>Array(500).fill(null)));assert.equal(c.read(enc(s)).length,500);
});
test('randomized exact scalar and shape comparisons, including different object key orders',async()=>{
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb',' x',null,true,false,1245,-23,0.125,1e-20];const keys=['10','2','a','00','__proto__','name','b','中'];
 for(let i=0;i<180;i++){
  const data=Array.from({length:1+rand()%18},()=>i%2?Array.from({length:rand()%8},()=>vals[rand()%vals.length]):Object.fromEntries(Array.from({length:rand()%8},()=>[keys[rand()%keys.length],vals[rand()%vals.length]])));
  const s=JSON.stringify(data);assert.deepEqual(c.read(enc(s)),parseJSON(s));const before=await convertData(args(s,'TSV')),[after]=await convertData({...args(s,'TSV'),jsonReader:c});assert.deepEqual(after.bytes,before[0].bytes)
 }
});
test('actual worker: direct CSV, direct XLSX, small JSON old path, malformed input rejected',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};await import('../data-worker.js?v=json0221');
  const big=JSON.stringify(Array.from({length:2000},(_,i)=>[i,'Строка '+i,true,null]));
  for(const [s,target,engine] of [[big,'CSV','blood-json-pipeline'],[big,'XLSX','blood-json-xlsx-pipeline'],['[[1]]','JSON',undefined]]){const a=args(s,target);await self.onmessage({data:a});const [before]=await convertData(a);assert.deepEqual(result.results[0].bytes,before.bytes);assert.equal(result.results[0].metadata.engine,engine)}
  await self.onmessage({data:args(big.slice(0,-1),'CSV')});assert.match(result.error,/Некорректный JSON/);
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
test('direct native XLSX frame is byte-identical to legacy frame for arrays, sparse records and duplicate scalars',async()=>{
 const {frameXlsx,verifyXLSX}=await import('../blood-lab/xlsx/core.mjs');
 for(const s of ['[[1,"001",true,null],[],["текст & < > 😀","a\\r\\nb"],[false,-12.125]]','[{"id":1,"b":true},{"id":2,"c":"hello"},{"id":3,"b":null}]','[{"a":1,"a":2},{"a":false}]','\uFEFF [["\uFEFF",1e-20]]','[{"__proto__":"safe","constructor":false},{"other":"值"}]']){
  const rows=parseJSON(s.replace(/^\uFEFF/,'')),frame=c.xlsxFrame(enc(s));
  assert.deepEqual(frame,frameXlsx(rows));
  const result=await compare(s,'XLSX','blood-json-xlsx-pipeline');assert.equal(result.metadata.reader,'blood-json');verifyXLSX(result.bytes,rows);
 }
});
test('noncanonical numbers and JS key order must fall back exactly, including later row mismatches',async()=>{
 for(const s of ['[[1.00,-0,1e2]]','[[1],[1.00]]','[{"b":1,"2":"two","1":"one"}]','[{"a":1},{"a":2,"3":3,"1":1}]','[[1e-400]]']){
  await compare(s,'XLSX','blood-xlsx');
 }
});
test('XLSX verified frame refuses altered first or later values, extra rows and forbidden XML text',async()=>{
 const {frameXlsx}=await import('../blood-lab/xlsx/core.mjs'),r=[[1,'x'],[2,'y']];
 for(const bad of [[[0,'x'],[2,'y']],[[1,'x'],[2,'z']],[[1,'x'],[2,'y'],[3,'z']]])assert.throws(()=>xlsx.writeVerifiedFrame(frameXlsx(bad),r));
 for(const v of ['\u0000','_x0041_','\uFFFF','a'.repeat(32768),'\ud800'])assert.throws(()=>xlsx.writeVerifiedFrame(frameXlsx([['safe']]),[[v]]));
 assert.throws(()=>xlsx.writeVerifiedFrame(Uint8Array.from([0,1,2]),r));
});
test('native direct XLSX 180 randomized ragged or sparse scalar tables match verified former writer',async()=>{
 let seed=381321;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb',' x',null,true,false,1245,-23,0.125,1e-20];const keys=['b','a','00','__proto__','name','中'];
 for(let i=0;i<180;i++){
  const data=Array.from({length:1+rand()%18},()=>i%2?Array.from({length:1+rand()%8},()=>vals[rand()%vals.length]):Object.fromEntries(Array.from({length:1+rand()%8},()=>[keys[rand()%keys.length],vals[rand()%vals.length]])));
  const s=JSON.stringify(data);await compare(s,'XLSX','blood-json-xlsx-pipeline');
 }
});
test('native XLSX frame bounds shape, sparse lookup budget, and oversized input',()=>{
 assert.throws(()=>c.xlsxFrame(enc(JSON.stringify([Array(513).fill('a')]))));assert.throws(()=>c.xlsxFrame(new Uint8Array(8*1048576+1)));
 assert.throws(()=>c.xlsxFrame(enc('[[],[]]')));assert.throws(()=>c.xlsxFrame(enc('[{},{}]')));
 const wide=JSON.stringify(Array.from({length:1000},()=>Object.fromEntries(Array.from({length:80},(_,i)=>['k'+i,i]))));assert.throws(()=>c.xlsxFrame(enc(wide)));
});
