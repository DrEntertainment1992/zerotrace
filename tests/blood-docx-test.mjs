import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodDOCX,verifyDocxText,verifyTxtHtml} from '../blood-lab/docx/core.mjs';
import {makeDocx,parseDocx,plainDoc,htmlDoc,convertDocument} from '../doc-core.js';
import {packZip,unpackZip} from '../zip-core.js?v=0224';
const c=await makeBloodDOCX(await fs.readFile(new URL('../blood-lab/docx/docx.wasm',import.meta.url)));
const enc=s=>new TextEncoder().encode(s),dec=b=>new TextDecoder().decode(b);
const path='word/document.xml',p=(text,level=0)=>({kind:'p',text,level}),tbl=rows=>({kind:'table',rows});
const edit=(b,f)=>packZip(unpackZip(b).map(x=>x.name===path?{...x,bytes:enc(f(dec(x.bytes)))}:x));
const expected=b=>plainDoc(parseDocx(b).blocks);
test('native exact UTF-8 paragraphs, headings, empty lines, tabs, line breaks and tables',()=>{
 const b=makeDocx([p('Заголовок',1),p('Кириллица 😀 漢字 & < > " \tABC\nД'),p(''),tbl([['А','Б\nC',''],['','Д',' ']]),p('done')]);assert.equal(dec(c.read(b).bytes),expected(b));
});
test('native XML literal and numeric entity decoding, list marker, paragraph runs and hyperlink text',()=>{
 let b=makeDocx([p('one'),p('two'),p('three')]);b=edit(b,x=>x.replace('<w:p><w:r><w:t xml:space="preserve">one','<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t xml:space="preserve">one').replace('>two</w:t>','>a&#13;b&#x1F600;&quot;&apos;&amp;</w:t>').replace('<w:r><w:t xml:space="preserve">three</w:t></w:r>','<w:hyperlink><w:r><w:t>three</w:t></w:r></w:hyperlink>'));
 assert.equal(dec(c.read(b).bytes),expected(b));assert.equal(dec(c.read(b).bytes),'• one\na\rb😀"\'&\nthree');
});
test('native multi-paragraph cells and consecutive tables, including empty cells',()=>{
 let b=makeDocx([tbl([['one','two'],['three','four']]),tbl([['','']]),p('')]);b=edit(b,s=>s.replace('>one</w:t></w:r></w:p>','>one</w:t></w:r></w:p><w:p><w:r><w:t>second</w:t></w:r></w:p>'));assert.equal(dec(c.read(b).bytes),expected(b));
});
test('native verifier rejects text changes and wrong separators',()=>{
 const b=makeDocx([p('a'),tbl([['b','c']])]),xml=dec(unpackZip(b).find(f=>f.name===path).bytes),value=expected(b);assert.deepEqual(verifyDocxText(xml,value),{blocks:2});
 for(const v of ['a\nb c','a\nb\tc\n','a\nC\tb','a\nb'])assert.throws(()=>verifyDocxText(xml,v));
});
test('unsupported body elements, namespaces, nested tables and malformed XML are refused natively',()=>{
 const b=makeDocx([p('a'),tbl([['b']])]);
 for(const f of [s=>s.replace('>a</w:t>','>&bad;</w:t>'),s=>s.replace('>a</w:t>','>a\r\nb</w:t>'),s=>s.replace('<w:r>','<w:del><w:r>').replace('</w:r>','</w:r></w:del>'),s=>s.replace('<w:t xml:space="preserve">a','<w:t xmlns:w="urn:wrong">a'),s=>s.replace('</w:p>','</w:r>'),s=>s.replace('>a</w:t>','><![CDATA[a]]></w:t>'),s=>s.replace('<w:tbl><w:tblPr>','<w:tbl><w:tbl><w:tblPr>'),s=>s.replace('<w:r>','<w:unknown><w:r>').replace('</w:r>','</w:r></w:unknown>')])assert.throws(()=>c.read(edit(b,f)));
 const bad=b.slice();bad[40]^=1;assert.throws(()=>c.read(bad));
});
test('native ZIP rejects macros, DTD; ignored additional parts counted as previously',()=>{
 const b=makeDocx([p('safe')]),parts=unpackZip(b);
 assert.throws(()=>c.read(packZip([...parts,{name:'word/vbaProject.bin',bytes:enc('bad')}])));assert.throws(()=>c.read(edit(b,s=>s.replace('<w:document','<!DOCTYPE x><w:document'))));
 const withExtras=packZip([...parts,{name:'word/header1.xml',bytes:enc('<w:header/>')},{name:'word/media/image.png',bytes:enc('not a picture')}]);assert.equal(c.read(withExtras).ignored,parseDocx(withExtras).ignored);
});
test('100 randomized documents exact text differential with previous Saxes parser',()=>{
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb','\t','\n',' '];
 for(let i=0;i<100;i++){const blocks=Array.from({length:1+rand()%18},()=>rand()%3===0?tbl(Array.from({length:1+rand()%5},()=>Array.from({length:1+rand()%5},()=>vals[rand()%vals.length]))):p(vals[rand()%vals.length],rand()%7));const b=makeDocx(blocks);assert.equal(dec(c.read(b).bytes),expected(b))}
});
test('native worker reads DOCX text and falls back for unsupported, preserves downloadable bytes',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
 await import('../data-worker.js?v=docx0214');const input=makeDocx(Array.from({length:10000},(_,i)=>p('Строка '+i+' 😀',i%7)));assert(input.length>=32768);
 const data={input:input.buffer,type:'DOCX',target:'TXT',name:'doc.docx'};await self.onmessage({data});assert.equal(result.results[0].metadata.engine,'blood-docx');assert.equal(dec(result.results[0].bytes),expected(input));
 const fallback=edit(input,s=>s.replace('>Строка 0 😀</w:t>','><![CDATA[Строка 0 😀]]></w:t>'));await self.onmessage({data:{...data,input:fallback.buffer}});assert.equal(result.results[0].metadata.engine,undefined);assert.equal(dec(result.results[0].bytes),expected(fallback));
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
test('native original XML CRC and every secondary ZIP entry are still checked',async()=>{
 const {openZip}=await import('../zip-core.js?v=0224'),b=makeDocx([p('test')]),parts=unpackZip(b),a=openZip(b);
 const e=a.entries.find(e=>e.name===path),xml=a.extract(e.index);assert.equal(a.verify(e.index,xml),true);
 const wrong=xml.slice();wrong[wrong.length-1]^=1;assert.throws(()=>a.verify(e.index,wrong),/CRC32/);assert.throws(()=>a.verify(e.index,xml.subarray(1)),/размер/);
 // Corrupt local and central CRC for one normal entry, keeping header
 // agreement so the independent inflate/CRC check, not just headers, catches it.
 function corruptCRC(bytes,name){const x=bytes.slice(),d=new DataView(x.buffer),dec=new TextDecoder();let central=-1,local=-1;
  for(let i=0;i+46<x.length;i++){if(d.getUint32(i,true)===0x02014b50){const n=d.getUint16(i+28,true);if(dec.decode(x.subarray(i+46,i+46+n))===name){central=i;local=d.getUint32(i+42,true);break}}}
  assert(central>=0);const v=d.getUint32(central+16,true)^1;d.setUint32(central+16,v,true);if(!(d.getUint16(local+6,true)&8))d.setUint32(local+14,v,true);return x;
 }
 for(const name of [path,'[Content_Types].xml','_rels/.rels'])assert.throws(()=>c.read(corruptCRC(b,name)));
 const extra=packZip([...parts,{name:'word/header1.xml',bytes:enc('<w:header/>')}]);assert.throws(()=>c.read(corruptCRC(extra,'word/header1.xml')));
});
test('specialized lexical reader fails closed on invalid expanded attribute names and namespace bindings',()=>{
 const b=makeDocx([p('x')]);
 for(const f of [
  s=>s.replace('<w:document ','<w:document xmlns:x="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ').replace('<w:p>','<w:p w:rsidR="1" x:rsidR="2">'),
  s=>s.replace('<w:document ','<w:document xmlns:xmlns="urn:bad" '),
  s=>s.replace('<w:document ','<w:document xmlns:x="http://www.w3.org/XML/1998/namespace" '),
  s=>s.replace('<w:p>','<w:p w:bad:attr="x">'),
  s=>s.replace('>x</w:t>','>&#0;</w:t>'),
  s=>s.replace('>x</w:t>','>x]]>y</w:t>')
 ])assert.throws(()=>c.read(edit(b,f)));
});

test('native DOCX HTML matches original headings, lists, multiple cell paragraphs and safe HTML exactly',()=>{
 let b=makeDocx([p('Heading <script> & " 😀',1),p('Russian',0),p('outline',2),p('one'),tbl([['line1','x\ny'],['end']]),tbl([['','']]),p('')]);
 b=edit(b,x=>x.replace('>Russian</w:t>','>Russian</w:t>').replace('<w:p><w:r><w:t xml:space="preserve">Russian','<w:p><w:pPr><w:pStyle w:val="Заголовок 4"/></w:pPr><w:r><w:t xml:space="preserve">Russian').replace('<w:p><w:r><w:t xml:space="preserve">one','<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t xml:space="preserve">one').replace('>line1</w:t></w:r></w:p>','>line1</w:t></w:r></w:p><w:p><w:r><w:t>line2</w:t></w:r></w:p>'));
 const html=dec(c.read(b,true).bytes);assert.equal(html,htmlDoc(parseDocx(b).blocks));assert.match(html,/<h4>Russian<\/h4>/);assert.match(html,/<td>line1<br>line2<\/td>/);assert.match(html,/&lt;script&gt;/);assert(!html.includes('<script>'));assert.match(html,/default-src 'none'/);
});
test('native DOCX HTML rejects mismatched heading/data and structural injection',()=>{
 const b=makeDocx([p('safe',2),tbl([['a','b']])]),xml=dec(unpackZip(b).find(f=>f.name===path).bytes),value=htmlDoc(parseDocx(b).blocks);
 assert.deepEqual(verifyDocxText(xml,value,true),{blocks:2});
 for(const v of [value.replace('<h2>','<h3>'),value.replace('>a</td>','>x</td>'),value.replace('</body>','<script>x</script></body>'),value.replace("default-src 'none'","default-src *")])assert.throws(()=>verifyDocxText(xml,v,true));
});
test('native direct TXT HTML exact BOM, line breaks, escaping, Unicode and controls',async()=>{
 for(const value of ['','\ufeffa\r\n\tБ<>&"\' 😀\r\n\r\n','\ufeff\ufefftext','line\x00\x01\x0b\x0c\x1f\r\n','<script>alert(1)</script>','\t\n\n\n','a\r\nb\rc\n']){
  const input=enc(value),[legacy]=await convertDocument({input,type:'TXT',target:'HTML',name:'test.txt'}),native=c.readTextHtml(input);assert.deepEqual(native.bytes,legacy.bytes);assert.equal(verifyTxtHtml(input,dec(native.bytes)),true);
 }
 assert.throws(()=>c.readTextHtml(Uint8Array.of(0xff,0xff)));assert.throws(()=>c.readTextHtml(enc('\n'.repeat(20000))));
 assert.throws(()=>verifyTxtHtml(enc('a'),'<p>a</p>'));
});
test('100 randomized structured HTML documents match original reader and serializer',()=>{
 let seed=38127;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb','\t','\n',' '];
 for(let i=0;i<100;i++){const blocks=Array.from({length:1+rand()%18},()=>rand()%3===0?tbl(Array.from({length:1+rand()%5},()=>Array.from({length:1+rand()%5},()=>vals[rand()%vals.length]))):p(vals[rand()%vals.length],rand()%7));const b=makeDocx(blocks);assert.equal(dec(c.read(b,true).bytes),htmlDoc(parseDocx(b).blocks))}
});
test('actual worker HTML native routes, unsupported DOCX fallback, and small TXT fallback',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};
  await import('../data-worker.js?v=html0218');
  const blocks=Array.from({length:10000},(_,i)=>p('Строка '+i+' 😀',i%7)),doc=makeDocx(blocks),txt=enc(blocks.map(b=>b.text).join('\r\n'));
  for(const [input,type] of [[doc,'DOCX'],[txt,'TXT'],[edit(doc,s=>s.replace('>Строка 0 😀</w:t>','><![CDATA[Строка 0 😀]]></w:t>')),'DOCX'],[enc('small'),'TXT']]){
   const native=input===doc||input===txt,args={input:input.buffer,type,target:'HTML',name:'test.'+type.toLowerCase()};
   await self.onmessage({data:args});const [legacy]=await convertDocument(args);assert.equal(result.results[0].metadata.engine,native?'blood-html':undefined);assert.deepEqual(result.results[0].bytes,legacy.bytes);
  }
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
test('heading style and outline overrides are checked independently, including alternate namespace attributes',()=>{
 const b=makeDocx([p('Heading'),p('Другой'),p('third')]);
 const v=edit(b,s=>s.replace('<w:p><w:r><w:t xml:space="preserve">Heading','<w:p><w:pPr><w:pStyle w:val="hEaDiNg 5"/><w:outlineLvl w:val=\'1\'/></w:pPr><w:r><w:t xml:space="preserve">Heading').replace('<w:p><w:r><w:t xml:space="preserve">Другой','<w:p><w:pPr><w:pStyle w:val="заголовок3"/></w:pPr><w:r><w:t xml:space="preserve">Другой'));
 assert.equal(dec(c.read(v,true).bytes),htmlDoc(parseDocx(v).blocks));
 const alternate=edit(v,s=>s.replace('<w:document ','<w:document xmlns:x="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ').replace('w:val="заголовок3"','x:val="заголовок3"'));
 assert.throws(()=>c.read(alternate,true));assert.match(htmlDoc(parseDocx(alternate).blocks),/<h3>Другой<\/h3>/);
});
test('legacy fallback retains CDATA text in DOCX, escapes it in HTML',async()=>{
 const b=edit(makeDocx([p('test')]),s=>s.replace('>test</w:t>','><![CDATA[<em> & 😀]]></w:t>'));
 assert.throws(()=>c.read(b,true));assert.equal(plainDoc(parseDocx(b).blocks),'<em> & 😀');
 const [r]=await convertDocument({input:b,type:'DOCX',target:'HTML',name:'test.docx'});
 assert.match(dec(r.bytes),/<p>&lt;em&gt; &amp; 😀<\/p>/);
});
