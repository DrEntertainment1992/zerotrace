import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodCSV,verifyCSVWritten,frameRows} from '../blood-lab/csv/core.mjs';
import {convertData,parseCSV,serializeCSV,csvValue} from '../data-core.js';
import * as X from '../vendor/sheetjs/xlsx.mjs';
const binary=await fs.readFile(new URL('../blood-lab/csv/csv.wasm',import.meta.url)),c=await makeBloodCSV(binary),encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
for(const [sep,targetSep] of [[',','\t'],[';','\t'],['\t',',']])test('native direct delimited writer '+JSON.stringify(sep)+' -> '+JSON.stringify(targetSep),()=>{
 for(const s of ['','\ufeff','\n','\r','\n\n','a'+sep,'""',sep,'a'+sep+'"a""b"\r\n"汉字😀"'+sep+'00123\n','a'+sep+'"b\r\nc"\r\n','a'+sep+'\u0000']){
  const b=encode(s),rows=parseCSV(decode(b),sep),expected=encode(serializeCSV(rows,targetSep)),actual=c.writeSource(b,rows,sep,targetSep);
  assert.deepEqual(actual,expected);verifyCSVWritten(actual,rows,targetSep)
 }
});
for(const sep of [',','\t'])test('native framed writer numbers, booleans, null, empty/ragged rows '+JSON.stringify(sep),()=>{
 const rows=[[],[''],[0,-0,1e30,false,null,'00123','-12.5','😀','x'+sep,'a\r\nb','"quotes"','a\u0000b'],['tail']];
 assert.deepEqual(c.writeRows(rows.map(r=>r.map(csvValue)),sep),encode(serializeCSV(rows,sep)));
 assert.deepEqual(c.writeRows([],sep),encode(serializeCSV([],sep)));
});
test('differential randomized writing preserves exact bytes',()=>{
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};
 const cells=['','001','0','😀','часы','a,b','a;b','a\tb','"','""','\u0000','a\r\n','a\n"b"','\ufeff','\u2028','\\','a\r'];
 for(let i=0;i<500;i++){
  const sep=[',',';','\t'][i%3],out=sep===','?'\t':',',nl=['\r\n','\r','\n'][i%3];
  const rows=Array.from({length:1+rand()%18},()=>Array.from({length:1+rand()%12},()=>cells[rand()%cells.length]));
  const source=rows.map(row=>row.map(v=>'"'+v.replaceAll('"','""')+'"').join(sep)).join(nl)+(i%2?nl:'');
  assert.deepEqual(c.writeSource(encode(source),rows,sep,out),encode(serializeCSV(rows,out)));
  assert.deepEqual(c.writeRows(rows,out),encode(serializeCSV(rows,out)));
 }
});
test('malformed output, BOM, quoting, row terminators and trailing bytes rejected',()=>{
 const rows=[['x','a"b'],['']];for(const text of ['x,"a""b"\r\n\r\n','\ufeffx,"a""b"\n\n','\ufeffx,"a"b"\r\n\r\n','\ufeff"x","a""b"\r\n\r\n','\ufeffx,"a""c"\r\n\r\n','\ufeffx,"a""b"\r\n\r\nextra'])assert.throws(()=>verifyCSVWritten(encode(text),rows,','));
});
test('frame and native shape/output bounds',()=>{
 assert.throws(()=>frameRows([['x'.repeat(10*1048576)]]),/лимит/);
 assert.equal(frameRows([['x'.repeat(4*1048576)]]).length,4*1048576+12);
 assert.throws(()=>c.writeRows([Array(513).fill('a')],','));assert.throws(()=>c.writeSource(encode('"bad'),[['bad']],',','\t'));
});
for(const [type,sep] of [['CSV',';'],['TSV','\t']])test(type+' direct native parse AND write',async()=>{
 const source='имя'+sep+'код'+sep+'заметка\r\n"Анна 😀"'+sep+'00123'+sep+'"строка 1\nстрока 2"\r\n',input=encode(source),args={input,type,target:type==='CSV'?'TSV':'CSV',name:'данные.'+type.toLowerCase()};
 const [old]=await convertData(args),[r]=await convertData({...args,csvCodec:c});assert.equal(r.metadata.engine,'blood-csv');assert.equal(r.metadata.writer,'blood-csv');assert.deepEqual(r.bytes,old.bytes);
});
for(const target of ['CSV','TSV'])test('JSON -> '+target+' native writer preserves scalars and ragged rows',async()=>{
 const args={input:encode(JSON.stringify([[1,true,null,'00123','x,y','a\nb'],[],['only']])),type:'JSON',target,name:'json.json'};
 const [old]=await convertData(args),[r]=await convertData({...args,csvCodec:c});assert.equal(r.metadata.engine,'blood-csv-write');assert.equal(r.metadata.writer,'blood-csv');assert.deepEqual(r.bytes,old.bytes);
});
test('XLSX multitab cached values to CSV native output exact',async()=>{
 const wb=X.utils.book_new();let ws=X.utils.aoa_to_sheet([['name','count'],['00123',7],['😀',null]]);
 ws.B2={t:'n',v:7,f:'3+4'};X.utils.book_append_sheet(wb,ws,'Один');X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet([[false,null,'a,b']]),'Два');
 const args={input:X.write(wb,{type:'array',bookType:'xlsx'}),type:'XLSX',target:'CSV',name:'table.xlsx'};
 const old=await convertData(args),r=await convertData({...args,csvCodec:c});assert.equal(r.length,2);
 for(let i=0;i<r.length;i++){assert.deepEqual(r[i].bytes,old[i].bytes);assert.equal(r[i].metadata.writer,'blood-csv')}
 assert.match(r[0].metadata.note,/формул: 1/);
});
test('formula guard works before native write, and native failure falls back',async()=>{
 const args={input:encode('[["=WEBSERVICE(1)"]]'),type:'JSON',target:'CSV',name:'unsafe.json'};
 await assert.rejects(convertData({...args,csvCodec:c}),/формула/);
 for(const x of ['\tbad','\n=1','  @SUM(1)','＝2','＋1','－2','＠x'])await assert.rejects(convertData({...args,input:encode(JSON.stringify([[x]])),csvCodec:c}),/формула/);
 const good={...args,input:encode('[["00123",false,-4]]')},[r]=await convertData({...good,csvCodec:{writeRows(){throw Error('trap')}}}),[ref]=await convertData(good);assert.deepEqual(r,ref);
});
test('worker JSON -> TSV native writer, small-file JS path',async()=>{
 const originalFetch=globalThis.fetch,originalSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
  await import('../data-worker.js?v=0224');
  const input=encode(JSON.stringify(Array.from({length:1000},()=>['данные длинная строка',123,false])));
  await self.onmessage({data:{input:input.buffer,type:'JSON',target:'TSV',name:'data.json'}});assert.equal(result.results[0].metadata.writer,'blood-json');
  await self.onmessage({data:{input:encode('[[1]]').buffer,type:'JSON',target:'CSV',name:'tiny.json'}});assert.equal(result.results[0].metadata.writer,undefined);
 }finally{globalThis.fetch=originalFetch;globalThis.self=originalSelf}
});
