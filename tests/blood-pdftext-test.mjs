import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {makeBloodPDFText,pdfTextPages,verifyPDFTextPages} from '../blood-lab/pdftext/core.mjs';
import {startPDFTextPilot} from '../pdf-text-pilot.mjs';
import * as pdf from '../vendor/pdfjs/pdf.mjs';
const c=await makeBloodPDFText(await fs.readFile(new URL('../blood-lab/pdftext/pdftext.wasm',import.meta.url)));
const enc=s=>new TextEncoder().encode(s);
// Deterministic classic-xref PDF with standard unembedded Helvetica.
function makePDF(pages,{flate=false,font='/Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding',extra='',form=false}={}){
 const b=s=>Buffer.from(s,'latin1'),objects=[null,b('<< /Type /Catalog /Pages 2 0 R >>'),null,b('<< /Type /Font '+font+' >>')];
 const kids=[];
 if(form){const s=b('BT /F1 12 Tf 10 10 Td (Form text) Tj ET');objects.push(Buffer.concat([b('<< /Type /XObject /Subtype /Form /BBox [0 0 300 100] /Resources << /Font << /F1 3 0 R >> >> /Length '+s.length+' >>\nstream\n'),s,b('\nendstream')]))}
 for(const text of pages){
  const pid=objects.length,cid=pid+1;kids.push(pid+' 0 R');const raw=b(text),stream=flate?deflateSync(raw):raw;
  objects.push(b('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> '+(form?'/XObject << /Fm1 4 0 R >>':'')+' >> /Contents '+cid+' 0 R >>'));
  objects.push(Buffer.concat([b('<< /Length '+stream.length+(flate?' /Filter /FlateDecode':'')+' >>\nstream\n'),stream,b('\nendstream')]));
 }
 objects[2]=b('<< /Type /Pages /Count '+pages.length+' /Kids ['+kids.join(' ')+'] >>');
 let chunks=[b('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')],offset=chunks[0].length,positions=[0];
 for(let i=1;i<objects.length;i++){positions.push(offset);const a=Buffer.concat([b(i+' 0 obj\n'),objects[i],b('\nendobj\n')]);chunks.push(a);offset+=a.length}
 chunks.push(b('xref\n0 '+objects.length+'\n0000000000 65535 f \n'+positions.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R '+extra+' >>\nstartxref\n'+offset+'\n%%EOF\n'));
 return new Uint8Array(Buffer.concat(chunks));
}
const lines=items=>'BT /F1 12 Tf 40 740 Td 14 TL '+items.map((s,i)=>(i?'T* ':'')+'('+s+') Tj').join('\n')+' ET';
async function reference(input){const task=pdf.getDocument({data:input.slice(),isEvalSupported:false,useSystemFonts:true});try{const doc=await task.promise,out=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),t=await p.getTextContent();out.push(t.items.map(x=>typeof x.str==='string'?x.str+(x.hasEOL?'\n':' '):'').join('').trimEnd())}return out}finally{await task.destroy()}}
test('native text matches PDF.js byte for byte for literal ASCII, escapes and page boundaries',async()=>{
 for(const flate of [false,true]){
  const input=makePDF([lines(['First page','Line two with \\(parens\\) and \\\\ slash']),'',lines(['Last page','End'])],{flate});
  const native=c.read(input),ref=await reference(input);assert.deepEqual(native,ref);assert.equal(native[1],'');assert.deepEqual(verifyPDFTextPages(native,ref),ref);
 }
});
test('native extraction of 30 compressed pages matches PDF.js exactly',async()=>{
 const input=makePDF(Array.from({length:30},(_,i)=>lines(Array.from({length:40},(_,j)=>'Page '+i+' row '+j+' ASCII text '+i*j))),{flate:true});assert.deepEqual(c.read(input),await reference(input));
});
test('WinAnsi non-ASCII and unsupported font select fallback instead of silent character changes',async()=>{
 const input=makePDF([lines(['Caf\xe9'])]);assert.throws(()=>c.read(input));assert.match((await reference(input))[0],/Café/);
 const type0=makePDF([lines(['ASCII'])],{font:'/Subtype /Type0 /BaseFont /Test /Encoding /Identity-H'});assert.throws(()=>c.read(type0));
});
test('Form XObject overlooked by native reader fails exact comparison',async()=>{
 const input=makePDF([lines(['Main body'])+' /Fm1 Do'],{form:true});const native=c.read(input),ref=await reference(input);assert.match(ref[0],/Form text/);assert.throws(()=>verifyPDFTextPages(native,ref));
});
test('native bounds and malformed structures reject safely',()=>{
 for(const input of [enc('not a PDF'),new Uint8Array(4*1048576+1),makePDF(Array(31).fill(lines(['a']))),makePDF([lines(['a'])],{extra:'/Encrypt 99 0 R'})])assert.throws(()=>c.read(input));
 const good=makePDF([lines(['hello'])]);assert.throws(()=>c.read(good.subarray(0,good.length-25)));
});
test('frame rejects non-ASCII, control chars, absent terminator or excess pages',()=>{
 for(const v of [[],[97],[128,12],[0,12],Array(31).fill(12)])assert.throws(()=>pdfTextPages(Uint8Array.from(v)));
 assert.deepEqual(pdfTextPages(enc('a\n\f\fb\f')),['a','','b']);
 assert.throws(()=>verifyPDFTextPages(['b','a'],['a','b']));assert.throws(()=>verifyPDFTextPages(['a'],['a','']));assert.throws(()=>verifyPDFTextPages(['a '],['a']));
});
test('pilot chooses only exact pages and skips tiny files',async()=>{
 const file=new Blob([new Uint8Array(20000)]);let calls=0;
 const r=startPDFTextPilot(file,async()=>{calls++;return ['a','']});assert.deepEqual(await r.choose(['a','']),{pages:['a',''],native:true});assert.equal(calls,1);
 const mismatch=startPDFTextPilot(file,async()=>['bad']);assert.deepEqual(await mismatch.choose(['good']),{pages:['good'],native:false});
 const error=startPDFTextPilot(file,async()=>{throw Error('unsupported')});assert.deepEqual(await error.choose(['good']),{pages:['good'],native:false});
 const tiny=startPDFTextPilot(new Blob(['x']),async()=>{throw Error('must not launch')});assert.deepEqual(await tiny.choose(['small']),{pages:['small'],native:false});
});
test('slow and aborted pilot are terminated without using unverified candidate',async()=>{
 const file=new Blob([new Uint8Array(20000)]);let stopped=false;
 const r=startPDFTextPilot(file,(_,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>{stopped=true;resolve(['late'])},{once:true})));assert.deepEqual(await r.choose(['ref']),{pages:['ref'],native:false});assert.equal(stopped,true);
 const ctrl=new AbortController(),a=startPDFTextPilot(file,async()=>['ref'],ctrl.signal);ctrl.abort();assert.deepEqual(await a.choose(['ref']),{pages:['ref'],native:false});
});
test('actual data worker returns native candidate and rejects unsupported source',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};await import('../data-worker.js?v=pdftext0223');
  const input=makePDF([lines(['Worker test'])],{flate:true});await self.onmessage({data:{pdfTextPilot:true,input:input.buffer}});assert.deepEqual(result.results,['Worker test']);
  const bad=makePDF([lines(['Caf\xe9'])]);await self.onmessage({data:{pdfTextPilot:true,input:bad.buffer}});assert.match(result.error,/Blood PDF text/);
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});

// A narrow canonical ReportLab-shaped envelope, not a general PDF producer.
// All stream lengths and xref offsets are recomputed by this fixture.
function simplePDF(pages,{flate=false,width=612,height=792,mutatePage='',mutateCatalog='',mutateTrailer=''}={}){
 const b=s=>Buffer.from(s,'latin1'),n=pages.length,objects=[null,b('<<\n/F1 2 0 R\n>>'),b('<<\n/BaseFont /Helvetica /Encoding /WinAnsiEncoding /Name /F1 /Subtype /Type1 /Type /Font\n>>')];
 for(let i=0;i<n;i++)objects.push(b('<<\n/Contents '+(n+6+i)+' 0 R /MediaBox [ 0 0 '+width+' '+height+' ] /Parent '+(n+5)+' 0 R /Resources <<\n/Font 1 0 R /ProcSet [ /PDF /Text /ImageB /ImageC /ImageI ]\n>> /Rotate 0 /Trans <<\n\n>> '+mutatePage+'\n /Type /Page\n>>'));
 objects.push(b('<<\n/PageMode /UseNone /Pages '+(n+5)+' 0 R /Type /Catalog '+mutateCatalog+'\n>>'));
 objects.push(b('<< /Author (anonymous) /CreationDate (D:20270103) /Creator (anonymous) /Keywords () /ModDate (D:20270103) /Producer (ReportLab PDF Library - \\(opensource\\)) /Subject (unspecified) /Title (untitled) /Trapped /False >>'));
 objects.push(b('<< /Count '+n+' /Kids [ '+Array.from({length:n},(_,i)=>(i+3)+' 0 R').join(' ')+' ] /Type /Pages >>'));
 for(const text of pages){const raw=b(text),stream=flate?deflateSync(raw):raw;objects.push(Buffer.concat([b('<<\n'+(flate?'/Filter [ /FlateDecode ] ':'')+'/Length '+stream.length+'\n>>\nstream\n'),stream,b('endstream')]))}
 let chunks=[b('%PDF-1.3\n%\x93\x8c\x8b\x9e ReportLab Generated PDF document (opensource)\n')],offset=chunks[0].length,positions=[0];
 for(let i=1;i<objects.length;i++){positions.push(offset);const a=Buffer.concat([b(i+' 0 obj\n'),objects[i],b('\nendobj\n')]);chunks.push(a);offset+=a.length}
 chunks.push(b('xref\n0 '+objects.length+'\n0000000000 65535 f \n'+positions.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<<\n/ID\n[<0123456789abcdef0123456789abcdef><0123456789abcdef0123456789abcdef>]\n% ReportLab generated PDF document -- digest (opensource)\n/Info '+(n+4)+' 0 R\n/Root '+(n+3)+' 0 R\n/Size '+objects.length+'\n'+mutateTrailer+'>>\nstartxref\n'+offset+'\n%%EOF\n'));
 return new Uint8Array(Buffer.concat(chunks));
}
const simplePrefix='1 0 0 1 0 0 cm  BT /F1 12 Tf 14.4 TL ET\n';
const simpleLines=(lines,{x=40,y=740,size=10,leading=14}={})=>simplePrefix+'BT 1 0 0 1 '+x+' '+y+' Tm /F1 '+size+' Tf '+Number((size*1.2).toFixed(4))+' TL '+leading+' TL '+lines.map(s=>'('+s+') Tj T* ').join('')+'ET\n \n';
test('strict native PDF uncompressed/Flate and blank pages agree exactly with full PDF.js',async()=>{
 const {verifyStrictPDF}=await import('../blood-lab/pdftext/strict.mjs');
 for(const flate of [false,true]){
  const input=simplePDF([simpleLines(['A line of text','Second line 123 - sample.']),simplePrefix+' \n',simpleLines(['Last page'])],{flate});
  const native=c.read(input);assert.deepEqual(await verifyStrictPDF(input,native),await reference(input));
 }
});
test('strict syntax rejects wrong candidate, hidden objects, xref and extra fields',async()=>{
 const {verifyStrictPDF}=await import('../blood-lab/pdftext/strict.mjs');
 const valid=simplePDF([simpleLines(['Safe text']),simpleLines(['Other page'])]),native=c.read(valid);
 await assert.rejects(verifyStrictPDF(valid,['Safe text','altered']));await assert.rejects(verifyStrictPDF(valid,native.slice().reverse()));
 for(const opts of [{mutatePage:'/Annots []'},{mutateCatalog:'/OpenAction [3 0 R /Fit]'},{mutateTrailer:'/Prev 1'}]){
  await assert.rejects(verifyStrictPDF(simplePDF([simpleLines(['Safe text'])],opts),['Safe text']))
 }
 const bad=valid.slice();const x=new TextDecoder('latin1').decode(bad),off=x.lastIndexOf('0000000061');assert(off>0);bad[off+9]=50;await assert.rejects(verifyStrictPDF(bad,native));
 const trailing=Uint8Array.from([...valid,65]);await assert.rejects(verifyStrictPDF(trailing,native));
});
test('strict geometry refuses clipping, unusual leading, multiple text blocks, Unicode and abnormal spacing',async()=>{
 const {verifyStrictPDF}=await import('../blood-lab/pdftext/strict.mjs');
 const bad=[simpleLines(['Outside'],{x:600}),simpleLines(['Outside'],{y:800}),simpleLines(['Tight'],{leading:5}),simpleLines(['A  B']),simpleLines([' Café']),simpleLines(['A\\(B\\)']),simpleLines(['A'])+simpleLines(['B']),simpleLines(['A']).replace(' Tj ',' TJ '),simpleLines(['A']).replace('0 0 cm','0 1 cm')];
 for(const content of bad)await assert.rejects(verifyStrictPDF(simplePDF([content]),['A']));
});
test('strict randomized valid geometry and ASCII lines: every accepted result matches PDF.js',async()=>{
 const {verifyStrictPDF}=await import('../blood-lab/pdftext/strict.mjs');
 let seed=381321;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0};let matched=0;
 for(let i=0;i<80;i++){
  const size=[8,10,12,15][rand()%4],leading=size*1.5;
  const pages=Array.from({length:1+rand()%3},()=>simpleLines(Array.from({length:1+rand()%20},(_,j)=>'Page line '+j+' '+rand()+' test'),{size,leading,x:30+rand()%20,y:720}));
  const input=simplePDF(pages,{flate:i%2===0}),native=c.read(input);await verifyStrictPDF(input,native);assert.deepEqual(native,await reference(input));matched++;
 }assert.equal(matched,80);
});
test('strict pilot uses independently verified pages without reference and preserves legacy comparison on failure',async()=>{
 const b=simplePDF([simpleLines(Array.from({length:100},(_,i)=>'Row '+i+' test '.repeat(3)+'OK'),{leading:14})]); // pad outside input only for scheduling mock
 const file=new Blob([b,new Uint8Array(20000)]);
 const a=startPDFTextPilot(file,async()=>({pages:['verified'],strict:true}));assert.deepEqual(await a.fast(),['verified']);
 const d=startPDFTextPilot(file,async()=>({pages:['candidate'],strict:false}));assert.equal(await d.fast(),null);assert.deepEqual(await d.choose(['reference']),{pages:['reference'],native:false});
 const e=startPDFTextPilot(file,async()=>({pages:['candidate'],strict:false}));assert.equal(await e.fast(),null);assert.deepEqual(await e.choose(['candidate']),{pages:['candidate'],native:true});
});
test('actual worker reports strict only after document and text validation',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){result=v}};await import('../pdf-text-worker.mjs?v=nativepdf0224');
  const input=simplePDF([simpleLines(['Worker test'])],{flate:true});await self.onmessage({data:{pdfTextPilot:true,pdfTextFast:true,input:input.buffer}});assert.deepEqual(result.results,{pages:['Worker test'],strict:true});
  const fallback=simplePDF([simpleLines(['A'])+simpleLines(['B'])]);await self.onmessage({data:{pdfTextPilot:true,pdfTextFast:true,input:fallback.buffer}});assert.equal(result.results.strict,false);
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
