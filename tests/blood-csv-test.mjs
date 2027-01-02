import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodCSV,verifyCSVRows} from '../blood-lab/csv/core.mjs';
import {convertData,parseCSV} from '../data-core.js';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const binary=await fs.readFile(new URL('../blood-lab/csv/csv.wasm',import.meta.url));
const c=await makeBloodCSV(binary),encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
function run(source,sep){const b=encode(source),s=decode(b);const expected=parseCSV(s,sep),r=c.parse(b,s,sep);assert.deepEqual(r.rows,expected);assert.equal(decode(r.json),JSON.stringify(expected));assert.deepEqual(r.dimensions,verifyCSVRows(s,sep,expected));return r}
test('real pinned CSV WASM and hash rejection',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);const bad=binary.slice();bad[0]^=1;await assert.rejects(makeBloodCSV(bad),/контрольная сумма/)});
for(const sep of [',',';','\t'])test('unicode, escaped fields, CRLF and leading zeros '+JSON.stringify(sep),()=>{
 run('\ufeffимя'+sep+'код'+sep+'описание\r\n"Анна 😀"'+sep+'00123'+sep+'"строка 1\r\nстрока 2'+sep+' ""цитата"" \\ \u0000\u0007\b\f\t"\n終'+sep+'000'+sep+'"hello"\r',sep)
});
test('empty, BOM, blank records, trailing separators and mixed line terminators',()=>{
 for(const s of ['','\ufeff','\n','\r','\r\n','\n\n','a,','"a"','""',',','"a","b"\r\n\r\n','"a\r\nb",c\r\n','"a""b",c','a\r\n,\r\n"e"','1,,\r\n','a,\u0000','x,\ufeff','x,\u2028\u2029'])run(s,',');
});
test('strict malformed quotes and trailing characters reject',()=>{
 for(const s of ['"a,b','a"b','"x" ,"y"','"a"x','"a""','"""','"x"\u0000']){assert.throws(()=>parseCSV(s,','));assert.throws(()=>c.parse(encode(s),s,','));}
});
test('randomized valid and invalid small tables agree with prior JS parser',()=>{
 let seed=173167;const rng=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};
 const alphabet=['a','b','中','😀','"',';',',','\t','\r','\n','\u0000'];let valid=0,invalid=0;
 for(let i=0;i<1800;i++){
  const sep=[',',';','\t'][i%3];let s='';for(let j=0,n=rng()%90;j<n;j++)s+=alphabet[rng()%alphabet.length];
  let expected;try{expected=parseCSV(s,sep)}catch{assert.throws(()=>c.parse(encode(s),s,sep));invalid++;continue}
  const got=c.parse(encode(s),s,sep);assert.deepEqual(got.rows,expected);assert.equal(decode(got.json),JSON.stringify(expected));valid++;
 }assert(valid>100&&invalid>100);
});
test('structured fuzz preserves ragged rows, quoted and Unicode values',()=>{
 let seed=2713;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};
 const cells=['','001','0','😀','часы','a,b','a;b','a\tb','"','""','\u0000','\r\n','a\n"b"','\ufeff','\u2028','\\','\r'];
 for(let i=0;i<300;i++){
  const sep=[',',';','\t'][i%3],nl=['\r\n','\r','\n'][i%3];
  const rows=Array.from({length:1+rand()%18},()=>Array.from({length:1+rand()%8},()=>cells[rand()%cells.length]));
  const s=rows.map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(sep)).join(nl)+(i%2?nl:'');
  assert.deepEqual(run(s,sep).rows,rows);
 }
});
test('limits enforced before accepting output',()=>{
 for(const s of [','.repeat(512),'a\n'.repeat(50001),Array.from({length:600},()=>Array(512).fill('a').join(',')).join('\n')]){assert.throws(()=>c.parse(encode(s),s,','));assert.throws(()=>parseCSV(s,','));}
});
test('verifier refuses altered field, missing rows, extra rows and mismatched field boundaries',()=>{
 for(const [s,r] of [['a,b',[['a','c']]],['a,b',[['a,b']]],['"a","b"',[['a'],['b']]],['a\nb',[['a']]],['a\n',[['a'],['']]],['a"b',[['a"b']]],['"a"x',[['a']]],['a,',[['a']]]])assert.throws(()=>verifyCSVRows(s,',',r));
});
for(const [type,sep] of [['CSV',';'],['TSV','\t']])for(const target of ['JSON','XLSX',type==='CSV'?'TSV':'CSV'])test(type+' to '+target+' ordinary convertData exact',async()=>{
 const source='имя'+sep+'код'+sep+'заметка\r\n"Анна 😀"'+sep+'00123'+sep+'"строка 1\nстрока 2"\r\n',input=encode(source),args={input,type,target,name:'данные.'+type.toLowerCase()};
 const [old]=await convertData(args),[r]=await convertData({...args,csvCodec:c});assert.equal(r.metadata.engine,'blood-csv');assert.equal(r.metadata.rows,2);assert.equal(r.metadata.cols,3);assert.deepEqual(r.bytes,old.bytes)
});
test('formula protection and strict invalid UTF8/ambiguous CSV remain intact',async()=>{
 await assert.rejects(convertData({input:encode('name;value\nA;=WEBSERVICE(1)'),type:'CSV',target:'TSV',name:'unsafe.csv',csvCodec:c}),/формула/);
 const [r]=await convertData({input:encode('name;value\nA;=WEBSERVICE(1)'),type:'CSV',target:'XLSX',name:'safe.csv',csvCodec:c});const w=X.read(r.bytes,{type:'array'});assert.equal(w.Sheets.Sheet1.B2.t,'s');assert.equal(w.Sheets.Sheet1.B2.f,undefined);
 await assert.rejects(convertData({input:Uint8Array.of(0xff),type:'CSV',target:'JSON',name:'bad.csv',csvCodec:c}),/UTF-8/);
 await assert.rejects(convertData({input:encode('a,b;c'),type:'CSV',target:'JSON',name:'bad.csv',csvCodec:c}),/Неоднозначный/);
});
test('fallback preserves source behavior on trap and output cap',async()=>{
 const args={input:encode('x,y\n1,2'),type:'CSV',target:'JSON',name:'data.csv'},[r]=await convertData({...args,csvCodec:{parse(){throw Error('trap')}}}),[ref]=await convertData(args);assert.deepEqual(r,ref);await assert.rejects(convertData({...args,csvCodec:c,remaining:1}),/предел/)
});
test('actual data-worker entrypoint loads, handles native tables and existing ZIP/document branches',async()=>{
 const originalFetch=globalThis.fetch,originalSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});
  globalThis.self={postMessage(value){result=value}};
  await import('../data-worker.js?v=0213');
  const input=encode('name;code\r\n'+('строка;000123\r\n'.repeat(2200)));
  await self.onmessage({data:{input:input.buffer,type:'CSV',target:'JSON',name:'test.csv'}});
  assert.equal(result.results[0].metadata.engine,'blood-csv');assert.equal(result.results[0].metadata.rows,2201);
  await self.onmessage({data:{input:encode('a,b').buffer,type:'CSV',target:'JSON',name:'tiny.csv'}});
  assert.equal(result.results[0].metadata.engine,undefined);assert.deepEqual(JSON.parse(decode(result.results[0].bytes)),[['a','b']]);
  await self.onmessage({data:{pack:true,files:[{name:'a.txt',input:encode('test '.repeat(1000)).buffer}]}});
  const zip=result.results[0].bytes;assert.equal(result.results[0].metadata.kind,'archive');
  await self.onmessage({data:{input:zip.buffer,type:'ZIP',target:'Извлечь',name:'test.zip'}});
  assert.equal(decode(result.results[0].bytes),'test '.repeat(1000));
  await self.onmessage({data:{input:encode('Текст').buffer,type:'TXT',target:'HTML',name:'test.txt'}});
  assert.equal(result.results[0].metadata.kind,'document');assert.match(decode(result.results[0].bytes),/Текст/);
 }finally{globalThis.fetch=originalFetch;globalThis.self=originalSelf}
});
