import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodHTML,verifySimpleHtml,verifyHtmlText} from '../blood-lab/html/core.mjs';
import {parseHtml,plainDoc,htmlDoc,convertDocument} from '../doc-core.js';
const c=await makeBloodHTML(await fs.readFile(new URL('../blood-lab/html/html.wasm',import.meta.url)));
const enc=s=>new TextEncoder().encode(s),dec=b=>new TextDecoder().decode(b);
const args=input=>({input,type:'HTML',target:'TXT',name:'test.html'}),p=(text,level=0)=>({kind:'p',text,level}),tbl=rows=>({kind:'table',rows});
async function compare(s,engine){const input=enc(s),[a]=await convertDocument({...args(input),htmlReader:c}),[b]=await convertDocument(args(input));assert.equal(a.metadata.engine,engine);assert.deepEqual(a.bytes,b.bytes)}
test('native strict fragments and generated HTML exact against Parse5',async()=>{
 for(const s of ['<p>First</p><p>Second</p>','<p></p><p></p>','<p>Кириллица 😀 中 &amp; &lt; &gt; &quot; &apos; &#65; &#x1F600;</p><h4>Title</h4>','<p>a<br>  b\r\n c</p><table><tbody><tr><th>A</th><td>B</td></tr><tr><td>C</td></tr></tbody></table>','<table><tr></tr><tr><td>x</td></tr></table>\n<p>done</p>',htmlDoc([p('Heading',2),p('a & b\n\t😀'),tbl([['a','b'],['x']])])])await compare(s,'blood-html-fast')
});
test('native general subset with independent full HTML5 validation',async()=>{
 for(const s of ['<html><head><title>heading</title></head><body><h1>Hi</h1><p>Привет &amp; 😀 <b>текст</b><br>строка</p><table><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></table></body></html>','<div>text<span> inline</span></div><ul><li>one</li><li>two</li></ul>','<pre> test\n  line</pre>','<!-- comment --><p class="x">a <a href="https://invalid.example">link</a></p>','<p>before <img src="https://invalid.example"> after</p>'])await compare(s,'blood-html-read');
});
test('malformed, HTML5 repair, entities and unsupported structures stay on old route without loss',async()=>{
 for(const s of ['<p>1<p>2','<p>&nbsp;alpha &copy;</p>','<p>Hello<script>some < text</script> world</p>','<p>one</p><table>outside<tr><td>x</td></tr></table>','<p>numeric &#128;</p>','<p><svg><text>ignore</text></svg> visible</p>'])await compare(s,undefined)
});
test('strict verifier rejects wrong output, injected tags and noncanonical syntax',()=>{
 const s=enc('<p>safe</p><table><tr><td>A</td><td>B</td></tr></table>'),expected='safe\nA\tB';
 assert.equal(verifySimpleHtml(s,expected),true);
 for(const x of ['safe\nA B','safe\nA\tC','safe\nA\tB\n','unsafe\nA\tB'])assert.throws(()=>verifySimpleHtml(s,x));
 for(const x of ['<p class="x">safe</p>','<p>safe<script>x</script></p>','<p>safe<p>x','<p>&copy;</p>','<table><td>x</td></table>','<p>safe</p>trailing text'])assert.throws(()=>verifySimpleHtml(enc(x),'safe'));
 assert.throws(()=>verifyHtmlText(parseHtml(s).blocks,'safe\nA B'));
});
test('strict native 180 randomized generated HTML documents exactly match full parser',async()=>{
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb','\t','\n',' ','  a  b  ','Привет'];
 for(let i=0;i<180;i++){
  const blocks=Array.from({length:1+rand()%18},()=>rand()%3===0?tbl(Array.from({length:1+rand()%5},()=>Array.from({length:1+rand()%5},()=>vals[rand()%vals.length]))):p(vals[rand()%vals.length],rand()%7));
  const html=htmlDoc(blocks),input=enc(html);let expected;try{expected=plainDoc(parseHtml(input).blocks)}catch{assert.throws(()=>c.readFast(input));continue}
  assert.equal(dec(c.readFast(input)),expected);
 }
});
test('actual worker: strict native, full verified native and fallback, small file stays old',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};await import('../data-worker.js?v=html0219');
  const fragment=Array.from({length:4000},(_,i)=>'<p>Строка '+i+' 😀</p>').join('');
  for(const [s,engine] of [[fragment,'blood-html-fast'],['<html><body>'+fragment.replaceAll('<p>','<p class="a">')+'</body></html>','blood-html-read'],[fragment+'<p>&copy;</p>',undefined],['<p>small</p>',undefined]]){
   const input=enc(s),a=args(input.buffer);await self.onmessage({data:a});const [b]=await convertDocument(a);assert.equal(result.results[0].metadata.engine,engine);assert.deepEqual(result.results[0].bytes,b.bytes)
  }
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
test('numeric references, BOM and unusual whitespace either match HTML5 exactly or fallback',async()=>{
 const values=Array.from({length:160},(_,i)=>'a&#'+i+';b').concat(['a&#x1F600;b','a&#xD800;b','a&#x10FFFF;b','a&amp;copy;b','a\u00a0 b','a\u2003b','a\x00b','a\r\nb','a\x0bb','\uFEFF x']);
 for(const v of values){
  const input=enc('<p>'+v+'</p>'),[a]=await convertDocument({...args(input),htmlReader:c}),[b]=await convertDocument(args(input));
  assert.deepEqual(a.bytes,b.bytes,'source: '+JSON.stringify(v))
 }
});

test('native typed HTML frame retains headings and ragged tables exactly',async()=>{
 const {frameDocx}=await import('../blood-lab/docx/writer.mjs');
 for(const s of ['<h1>Title</h1><p>Text &amp; 😀</p><table><tr><th>A</th><th>B</th></tr><tr><td>last<br>line</td></tr></table><h6>small</h6>','<p></p><table><tr></tr><tr><td>x</td></tr></table><p>last</p>',htmlDoc([p('Heading',2),p('a & b\n\t😀'),tbl([['a','b'],['x']])])]){
  const input=enc(s),expected=parseHtml(input).blocks,{frame,blocks}=c.readBlocksFast(input);
  assert.deepEqual(blocks,expected);assert.deepEqual(frame,frameDocx(expected));assert.equal(verifySimpleHtml(input,blocks),true);
 }
});
test('native typed frame and strict verification reject altered kind, level, rows and lengths',async()=>{
 const {decodeHtmlFrame,verifyHtmlBlocks}=await import('../blood-lab/html/core.mjs');
 const input=enc('<h2>safe</h2><table><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></table>'),{frame,blocks}=c.readBlocksFast(input);
 assert.deepEqual(decodeHtmlFrame(frame),blocks);
 for(const edit of [v=>{v[4]=3},v=>{v[5]=7},v=>{v[6]=255},v=>{v[0]=255}]){const bad=frame.slice();edit(bad);assert.throws(()=>decodeHtmlFrame(bad))}
 assert.throws(()=>decodeHtmlFrame(frame.subarray(0,-1)));assert.throws(()=>decodeHtmlFrame(Uint8Array.from([...frame,1])));
 for(const mutate of [b=>{b[0].level=3},b=>{b[0].text='altered'},b=>{b[1].rows[1].push('extra')},b=>{b[1].rows.reverse()}]){
  const b=structuredClone(blocks);mutate(b);assert.throws(()=>verifySimpleHtml(input,b));assert.throws(()=>verifyHtmlBlocks(b,blocks));
 }
});
test('native frame, both Blood stages and independent OOXML verification match prior DOCX writer',async()=>{
 const {makeBloodDOCXWriter,frameDocx}=await import('../blood-lab/docx/writer.mjs'),{parseDocx}=await import('../doc-core.js');
 const w=await makeBloodDOCXWriter(await fs.readFile(new URL('../blood-lab/docx/write/docx-write.wasm',import.meta.url)));
 const cases=[
  ['<p>First</p><h4>Заголовок</h4><table><tr><td>A</td><td>B</td></tr><tr><td>last</td></tr></table>','blood-docx-pipeline-fast'],
  ['<html><body><main><h1>Hi</h1><p>Text <b>bold</b><br>end</p><ul><li>one</li><li>two</li></ul></main></body></html>','blood-docx-pipeline'],
  ['<p>&copy; &nbsp; &mdash;</p>','blood-docx-write'],
  ['<p>first<p>second','blood-docx-write']
 ];
 for(const [s,engine] of cases){
  const input=enc(s),q={...args(input),target:'DOCX'},[a]=await convertDocument({...q,htmlReader:c,docxWriter:w}),[b]=await convertDocument({...q,docxWriter:w});
  assert.equal(a.metadata.engine,engine);assert.deepEqual(a.bytes,b.bytes);assert.deepEqual(parseDocx(a.bytes).blocks,parseHtml(input).blocks)
 }
 const blocks=[p('test')];assert.throws(()=>w.writeFrame(frameDocx([p('wrong')]),blocks));
});
test('native 180 randomized structured frames and DOCX exports preserve logical blocks',async()=>{
 const {frameDocx,makeBloodDOCXWriter}=await import('../blood-lab/docx/writer.mjs');
 const w=await makeBloodDOCXWriter(await fs.readFile(new URL('../blood-lab/docx/write/docx-write.wasm',import.meta.url)));
 let seed=812341;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};const vals=['','001','😀','часы','a,b','"&<>','a\nb','\t','\n',' ','  a  b  ','Привет'];
 for(let i=0;i<180;i++){
  const src=Array.from({length:1+rand()%18},()=>rand()%3===0?tbl(Array.from({length:1+rand()%5},()=>Array.from({length:1+rand()%5},()=>vals[rand()%vals.length]))):p(vals[rand()%vals.length],rand()%7));
  const input=enc(htmlDoc(src));let expected;try{expected=parseHtml(input).blocks}catch{assert.throws(()=>c.readBlocksFast(input));continue}
  const {frame,blocks}=c.readBlocksFast(input);assert.deepEqual(blocks,expected);assert.deepEqual(frame,frameDocx(expected));assert.deepEqual(w.writeFrame(frame,blocks),w.writeBlocks(expected));
 }
});
test('actual worker: end-to-end native HTML DOCX routes and legacy reader fallback',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};await import('../data-worker.js?v=pipeline0220');
  const fragment=Array.from({length:4000},(_,i)=>'<h2>Строка '+i+'</h2><p>Текст 😀</p>').join('');
  const {makeBloodDOCXWriter}=await import('../blood-lab/docx/writer.mjs'),w=await makeBloodDOCXWriter(await fs.readFile(new URL('../blood-lab/docx/write/docx-write.wasm',import.meta.url)));
  for(const [s,engine] of [[fragment,'blood-docx-pipeline-fast'],['<html><body>'+fragment.replaceAll('<p>','<p class="a">')+'</body></html>','blood-docx-pipeline'],[fragment+'<p>&copy;</p>','blood-docx-write']]){
   const input=enc(s),a={...args(input.buffer),target:'DOCX'};await self.onmessage({data:a});const [b]=await convertDocument({...a,docxWriter:w});assert.equal(result.results[0].metadata.engine,engine);assert.deepEqual(result.results[0].bytes,b.bytes)
  }
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
