import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {frameDocx,verifyWrittenDocx,makeBloodDOCXWriter} from '../blood-lab/docx/writer.mjs';
import {parseDocx,parseHtml,plainDoc,makeDocx,convertDocument} from '../doc-core.js';
import {packZip,unpackZip} from '../zip-core.js?v=0222';
const c=await makeBloodDOCXWriter(await fs.readFile(new URL('../blood-lab/docx/write/docx-write.wasm',import.meta.url)));
const enc=s=>new TextEncoder().encode(s),dec=b=>new TextDecoder().decode(b);
const p=(text,level=0)=>({kind:'p',text,level}),tbl=rows=>({kind:'table',rows}),args=(input,type)=>({input,type,target:'DOCX',name:'test.'+type.toLowerCase()});
function exactPackage(native,old){const a=unpackZip(native),b=unpackZip(old);assert.equal(a.length,3);for(const f of a){const r=b.find(x=>x.name===f.name);assert(r);assert.deepEqual(f.bytes,r.bytes)}}
test('native direct TXT to DOCX exact normalized line endings, BOM, tabs, escaping, blank lines',async()=>{
 for(const s of ['\ufeffПервый & < > " \' 😀\r\n\tТаб\r\n\rUTF-8\n','\n\t\n','', '  a  \t\t  b  ', '\ufeff\ufeffstart']){
  const input=enc(s);const [native]=await convertDocument({...args(input,'TXT'),docxWriter:c}),[old]=await convertDocument(args(input,'TXT'));
  assert.equal(native.metadata.engine,'blood-docx-write');exactPackage(native.bytes,old.bytes);assert.equal(plainDoc(parseDocx(native.bytes).blocks),new TextDecoder().decode(input).replaceAll('\r\n','\n').replaceAll('\r','\n'));
 }
});
test('native HTML blocks, headings 1–6, body text and table values with ignored content',async()=>{
 const source='<h1>Заголовок</h1><h6>small</h6><p>Текст &amp; &lt;знак&gt;<br>нижняя строка</p><table><tr><th>A</th><th>B</th></tr><tr><td>Б</td><td>В<br>Г</td></tr><tr><td>last</td></tr></table><script>alert(1)</script><img src="https://invalid.example/a">';
 const input=enc(source),[native]=await convertDocument({...args(input,'HTML'),docxWriter:c}),[old]=await convertDocument(args(input,'HTML'));
 assert.equal(native.metadata.engine,'blood-docx-write');assert.match(native.metadata.note,/Пропущены/);exactPackage(native.bytes,old.bytes);const doc=parseDocx(native.bytes);assert.deepEqual(doc.blocks,parseHtml(input).blocks);
 const xml=dec(unpackZip(native.bytes).find(x=>x.name==='word/document.xml').bytes);assert.match(xml,/<w:tblGrid><w:gridCol w:w="4819"\/><w:gridCol w:w="4819"\/><\/w:tblGrid>/);assert.match(xml,/<w:gridAfter w:val="1"\/>/);assert(!xml.includes('invalid.example')&&!xml.includes('alert(1)'));
});
test('native blocks writer exact 100 randomized typed documents',()=>{
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb','\t','\n',' '];
 for(let i=0;i<100;i++){const blocks=Array.from({length:1+rand()%18},()=>rand()%3===0?tbl(Array.from({length:1+rand()%5},()=>Array.from({length:1+rand()%5},()=>vals[rand()%vals.length]))):p(vals[rand()%vals.length],rand()%7));const native=c.writeBlocks(blocks);exactPackage(native,makeDocx(blocks));assert.deepEqual(parseDocx(native).blocks,blocks)}
});
test('XML-level independent writer check detects changed payload, heading, relationships and injected parts',()=>{
 const blocks=[p('Heading',2),p('a & b'),tbl([['a','b'],['x']])],b=c.writeBlocks(blocks),entries=unpackZip(b);
 assert.equal(verifyWrittenDocx(b,blocks),true);
 for(const [path,f] of [
 ['word/document.xml',x=>x.replace('Heading','wrong')],['word/document.xml',x=>x.replace('w:val="1"','w:val="2"')],
 ['word/document.xml',x=>x.replace('>b</w:t>','>x</w:t>')],['_rels/.rels',x=>x.replace('word/document.xml','evil.xml')],
 ['word/document.xml',x=>x.replace('w:w="4819"','w:w="1"')]
 ])assert.throws(()=>verifyWrittenDocx(packZip(entries.map(z=>z.name===path?{...z,bytes:enc(f(dec(z.bytes)))}:z)),blocks));
 assert.throws(()=>verifyWrittenDocx(packZip([...entries,{name:'evil.xml',bytes:enc('bad')}]),blocks));
});
test('native writer refuses invalid XML text and resource bounds without silently changing supported text',()=>{
 for(const s of ['x\u0000y','x\u000by','x\rY','\ud800','\uffff'])assert.throws(()=>c.writeBlocks([p(s)]));
 assert.throws(()=>frameDocx([p('a',7)]));assert.throws(()=>frameDocx([tbl([Array(513).fill('a')])]));assert.throws(()=>frameDocx(Array.from({length:20001},()=>p('x'))));
});
test('actual worker TXT and HTML native results, unchanged old route for small files',async()=>{
 const f=globalThis.fetch,s=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};await import('../data-worker.js?v=writer0219');
 for(const [type,raw] of [['TXT',Array.from({length:4000},(_,i)=>'Строка '+i+' 😀').join('\r\n')],['HTML','<h1>Test</h1>'+Array.from({length:4000},(_,i)=>'<p>Строка '+i+' 😀</p>').join('')]]){
  const input=enc(raw);assert(input.length>=32768);await self.onmessage({data:args(input.buffer,type)});assert.equal(result.results[0].metadata.engine,type==='HTML'?'blood-docx-pipeline-fast':'blood-docx-write');const [old]=await convertDocument(args(input,type));exactPackage(result.results[0].bytes,old.bytes)
 }
 await self.onmessage({data:args(enc('small').buffer,'TXT')});assert.equal(result.results[0].metadata.engine,undefined);
 }finally{globalThis.fetch=f;globalThis.self=s}
});

test('optimized writer retains every escape and separator in long Unicode spans',()=>{
 const mixed='\t\n\t'+('ASCII Кириллица 😀 中 & < > " \' &#x9; '.repeat(350))+'\t\t\n';
 const blocks=[p(mixed,1),p(''),p('\t'),tbl([[mixed,''],['\n\t\n']])];
 const native=c.writeBlocks(blocks);exactPackage(native,makeDocx(blocks));assert.deepEqual(parseDocx(native).blocks,blocks);
});
test('bounded frame uses exact UTF-8 lengths and rejects overflow',()=>{
 const data='ASCII é Я 中 😀\t\n';
 const blocks=[p(data,6),tbl([[data,'']])],frame=frameDocx(blocks),v=new DataView(frame.buffer,frame.byteOffset,frame.byteLength);
 assert.equal(v.getUint32(0,true),2);assert.equal(frame[4],0);assert.equal(frame[5],6);
 const n=v.getUint32(6,true);assert.equal(n,enc(data).length);assert.deepEqual(frame.subarray(10,10+n),enc(data));
 assert.equal(frame[10+n],1);assert.equal(v.getUint32(11+n,true),1);assert.equal(v.getUint32(15+n,true),2);
 assert.equal(v.getUint32(19+n,true),n);assert.deepEqual(frame.subarray(23+n,23+2*n),enc(data));assert.equal(v.getUint32(23+2*n,true),0);assert.equal(frame.length,27+2*n);
 assert.throws(()=>frameDocx([p('😀'.repeat(2621440))]));
});
