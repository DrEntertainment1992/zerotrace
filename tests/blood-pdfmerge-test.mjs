import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PDFDocument,PDFName,PDFString,degrees,rgb} from '../vendor/pdf-lib/pdf-lib.mjs';
import {makeBloodPDFMerge,framePDFs} from '../blood-lab/pdfmerge/core.mjs';
import {verifyMergedPDF,allowNativePDF} from '../blood-lab/pdfmerge/verify.mjs';
import {mergePDF} from '../merge-core.mjs';
const c=await makeBloodPDFMerge(await fs.readFile(new URL('../blood-lab/pdfmerge/pdfmerge.wasm',import.meta.url)));
const n=s=>PDFName.of(s);
const fixture=async s=>new File([await fs.readFile(new URL('./fixtures/'+s,import.meta.url))],s);
const read=async f=>PDFDocument.load(f instanceof File?await f.arrayBuffer():f,{updateMetadata:false,throwOnInvalidObject:true});
async function makeFile(label,{rotate=0,crop=false,photo=false,objectStreams=true,intent=false,annotation=false}={}){
 const p=await PDFDocument.create();const page=p.addPage([400,300]);page.setRotation(degrees(rotate));
 if(crop){page.setCropBox(2,3,396,294);page.setBleedBox(4,4,392,292);page.setTrimBox(5,5,390,290)}
 page.drawText(label,{x:20,y:20,size:14,color:rgb(.1,.2,.3)});
 if(photo){const img=await p.embedJpg(await fs.readFile(new URL('../tests/fixtures/tagged.jpg',import.meta.url)));page.drawImage(img,{x:40,y:70,width:120,height:80})}
 if(intent){const profile=p.context.register(p.context.flateStream(new Uint8Array([0,1,2]),{N:3}));p.catalog.set(n('OutputIntents'),p.context.obj([{Type:'OutputIntent',S:'GTS_PDFA1',DestOutputProfile:profile,OutputConditionIdentifier:PDFString.of('sRGB')}]))}
 if(annotation){const ref=p.context.register(p.context.obj({Type:'Annot',Subtype:'Link',Rect:[20,20,60,40],A:{S:'URI',URI:PDFString.of('https://example.com/')}}));page.node.set(n('Annots'),p.context.obj([ref]))}
 return new File([await p.save({useObjectStreams:objectStreams})],label+'.pdf');
}
test('native combines existing PDF inputs in the requested order; all page streams checked',async()=>{
 const a=await fixture('pages.pdf'),b=await fixture('pdf-wide.pdf'),r=await mergePDF([b,a],{nativeCodec:c});
 assert.equal(r.engine,'blood-pdf-merge');assert.equal(r.pages,3);
 const v=verifyMergedPDF([await read(b),await read(a)],await read(r.bytes));assert.equal(v.pages,3);assert.ok(v.verifiedStreamBytes>0);
});
test('native preserves rotations, crop/bleed/trim boxes, embedded images and compressed-object sources',async()=>{
 const a=await makeFile('Source A',{rotate:90,crop:true,photo:true}),b=await makeFile('Source B',{objectStreams:false,rotate:180,crop:true});
 const r=await mergePDF([a,b],{nativeCodec:c});assert.equal(r.engine,'blood-pdf-merge');const out=await read(r.bytes);
 assert.deepEqual(out.getPages().map(p=>p.getRotation().angle),[90,180]);assert.deepEqual(out.getPage(0).getCropBox(),{x:2,y:3,width:396,height:294});
 const v=verifyMergedPDF([await read(a),await read(b)],out);assert.ok(v.verifiedStreamBytes>100);
});
test('native verifier rejects altered stream, page order, geometry and resource graph',async()=>{
 const a=await makeFile('First'),b=await makeFile('Second'),sources=[await read(a),await read(b)];
 const inputs=await Promise.all([a,b].map(async f=>new Uint8Array(await f.arrayBuffer()))),bytes=c.merge(inputs);
 const out=await read(bytes);out.getPage(0).drawText('modified',{x:10,y:30});assert.throws(()=>verifyMergedPDF(sources,out));
 const rev=await read(c.merge(inputs.slice().reverse()));assert.throws(()=>verifyMergedPDF(sources,rev));
 const crop=await read(bytes);crop.getPage(1).setCropBox(1,1,390,290);assert.throws(()=>verifyMergedPDF(sources,crop));
 const res=await read(bytes);res.getPage(0).node.Resources().set(n('Extra'),n('Changed'));assert.throws(()=>verifyMergedPDF(sources,res));
});
test('forms, annotations, document output intent and mixed input do not enter native merger',async()=>{
 const a=await makeFile('A'),annot=await makeFile('annot',{annotation:true}),i1=await makeFile('intent1',{intent:true}),i2=await makeFile('intent2',{intent:true});
 let calls=0;const loader=async()=>{calls++;return c};
 assert.equal(allowNativePDF(await read(annot)),false);assert.equal((await mergePDF([a,annot],{nativeCodec:loader})).engine,undefined);
 assert.equal(allowNativePDF(await read(i1)),false);assert.equal((await mergePDF([i1,i2],{nativeCodec:loader})).engine,undefined);
 await assert.rejects(mergePDF([i1,a],{nativeCodec:loader}),/OutputIntent/);
 const j=await fixture('tagged.jpg');await assert.rejects(mergePDF([a,j],{nativeCodec:loader}),/декодера/);assert.equal(calls,0);
 const form=await PDFDocument.create();const pg=form.addPage();form.getForm().createTextField('test').addToPage(pg);
 await assert.rejects(mergePDF([a,new File([await form.save()],'form.pdf')],{nativeCodec:c}),/формами/);
});
test('invalid native candidate falls back without changing previous page graph',async()=>{
 const a=await makeFile('One'),b=await makeFile('Two'),r=await mergePDF([a,b],{nativeCodec:{merge(){return Uint8Array.of(1,2,3)}}});
 assert.equal(r.engine,undefined);const src=[await read(a),await read(b)],out=await read(r.bytes);assert.equal(out.getPageCount(),2);
 const reverse=await mergePDF([a,b],{nativeCodec:{merge(inputs){return c.merge(inputs.slice().reverse())}}});assert.equal(reverse.engine,undefined);assert.equal((await read(reverse.bytes)).getPageCount(),2);
});
test('native frame and native reader reject bounds, malformed structures and >200 pages',async()=>{
 const a=new Uint8Array(await (await fixture('pages.pdf')).arrayBuffer());
 assert.throws(()=>framePDFs([a]));assert.throws(()=>framePDFs([a,new Uint8Array(8*1024**2+1)]));assert.throws(()=>framePDFs([new Uint8Array(7*1024**2),new Uint8Array(7*1024**2)]));
 assert.throws(()=>c.merge([a,new TextEncoder().encode('not a PDF')]));
 const p=await PDFDocument.create();for(let i=0;i<200;i++)p.addPage([100,100]);const many=new Uint8Array(await p.save());assert.throws(()=>c.merge([many,a]));
});
test('actual merge worker activates verified native route and preserves original error handling',async()=>{
 const oldFetch=globalThis.fetch,oldSelf=globalThis.self;let result;
 try{
  globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)),{status:200});globalThis.self={postMessage(v){if(!v.progress)result=v}};await import('../merge-worker.mjs?v=pdfmerge0225');
  const a=await fixture('pages.pdf'),b=await fixture('pdf-wide.pdf');
  await self.onmessage({data:{files:[b,a],policy:{mobile:true}}});assert.equal(result.engine,'blood-pdf-merge');assert.equal(result.pages,3);
  await self.onmessage({data:{files:[a,new File(['garbage'],'x.pdf')],policy:{mobile:true}}});assert.match(result.error,/Поддерживаются/);
 }finally{globalThis.fetch=oldFetch;globalThis.self=oldSelf}
});
