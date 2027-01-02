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
