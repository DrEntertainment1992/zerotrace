import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import {PDFDocument,PDFName,PDFDict,PDFArray,PDFRawStream,PDFString,degrees,rgb} from '../vendor/pdf-lib/pdf-lib.mjs';
import {mergePDF,validateMergeFiles,mergeImageInfo} from '../merge-core.mjs';
import {initMagick,convertMagick} from '../magick-core.js';
import {inspectPDFColor,decodeASCII85} from '../pdf-color.js';
import {standardSRGB} from '../srgb-reference.js';
const n=s=>PDFName.of(s);
const fixture=async s=>new File([await fs.readFile(new URL('./fixtures/'+s,import.meta.url))],s);
let magick=false;
async function convert(bytes,type,remaining){if(!magick){await initMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>fs.readFile(new URL('../vendor/magick/magick.wasm.part'+p,import.meta.url))))));magick=true}return convertMagick(bytes,type,'PDF',{quality:1,losslessPDF:true,remaining})}
async function pdfFile(label,w=200,h=100,rotation=0,intent=false){
 const pdf=await PDFDocument.create();const page=pdf.addPage([w,h]);page.setRotation(degrees(rotation));page.setCropBox(2,3,w-4,h-6);page.drawText(label,{x:10,y:15,size:12,color:rgb(.1,.2,.3)});
 if(intent){const profile=pdf.context.register(pdf.context.flateStream(standardSRGB(),{N:3}));const intentDict=pdf.context.obj({Type:'OutputIntent',S:'GTS_PDFA1',OutputConditionIdentifier: PDFString.of('sRGB')});intentDict.set(n('OutputConditionIdentifier'),PDFString.of(intent===true?'sRGB':intent));intentDict.set(n('DestOutputProfile'),profile);pdf.catalog.set(n('OutputIntents'),pdf.context.obj([intentDict]))}
 return new File([await pdf.save()],label+'.pdf');
}
async function doc(f){return PDFDocument.load(await f.arrayBuffer(),{updateMetadata:false})}
function profiles(pdf){
 const out=[];for(const [,o] of pdf.context.enumerateIndirectObjects())if(o instanceof PDFRawStream&&o.dict.has(n('N'))){const bytes=o.getContents();out.push(Buffer.from(bytes).toString('base64'))}
 return out.sort()
}
function streams(pdf){return pdf.context.enumerateIndirectObjects().filter(([_,o])=>o instanceof PDFRawStream&&o.dict.get(n('Subtype'))?.toString()==='/Image').map(([_,o])=>Buffer.from(o.getContents()).toString('base64')).sort()}
test('merge page order, media/crop box and rotation without rasterization',async()=>{
 const a=await pdfFile('A',200,100,90),b=await pdfFile('B',400,300,0);
 const r=await mergePDF([b,a]);const d=await PDFDocument.load(r.bytes);assert.equal(r.pages,2);assert.deepEqual(d.getPages().map(p=>[p.getWidth(),p.getHeight(),p.getRotation().angle]),[[400,300,0],[200,100,90]]);
 assert.deepEqual(d.getPage(1).getCropBox(),{x:2,y:3,width:196,height:94});assert.equal(streams(d).length,0);
});
test('mixed PDFs and images keep ICC resource streams, DPI and page order',async()=>{
 const sources=await Promise.all(['pages.pdf','tagged.png','pdf-wide.pdf','tagged.jpg','wide.png'].map(fixture));
 const img=await convert(new Uint8Array(await sources[1].arrayBuffer()),'PNG',80*1024**2),imgPDF=await PDFDocument.load(img.bytes);
 const r=await mergePDF(sources,{convertImage:convert});const d=await PDFDocument.load(r.bytes);
 assert.equal(r.pages,6);assert.deepEqual(r.parts.map(x=>x.pages),[2,1,1,1,1]);assert.deepEqual(r.parts[1].metadata.outputDpi,{x:300,y:200});
 assert.equal(r.parts[1].metadata.iccPreserved,true);assert.ok(Math.abs(d.getPage(2).getWidth()-33.6)<.01&&Math.abs(d.getPage(2).getHeight()-28.8)<.01);
 assert.ok(profiles(imgPDF).length);for(const x of profiles(imgPDF))assert.ok(profiles(d).includes(x));for(const x of streams(imgPDF))assert.ok(streams(d).includes(x));
 const wide=await doc(sources[2]);for(const x of profiles(wide))assert.ok(profiles(d).includes(x));
});
test('common output intent retained, different or untagged rejected',async()=>{
 const a=await pdfFile('A',100,100,0,true),b=await pdfFile('B',200,200,0,true),c=await pdfFile('C',100,100,0,'other'),plain=await pdfFile('plain');
 const r=await mergePDF([a,b]),d=await PDFDocument.load(r.bytes);assert.ok(d.catalog.has(n('OutputIntents')));assert.deepEqual(profiles(d),profiles(await doc(a)));
 await assert.rejects(mergePDF([a,c]),/OutputIntent/);await assert.rejects(mergePDF([a,plain]),/OutputIntent/)
});
test('active PDF and form PDF are rejected rather than silently altered',async()=>{
 const p=await PDFDocument.create();p.addPage();p.addJavaScript('hello','app.alert("x")');const js=new File([await p.save()],'script.pdf'),a=await pdfFile('plain');
 await assert.rejects(mergePDF([a,js]),/актив|интерактив/);
 const q=await PDFDocument.create();const page=q.addPage();q.getForm().createTextField('test').addToPage(page);const form=new File([await q.save()],'form.pdf');
 await assert.rejects(mergePDF([a,form]),/формами/);
});
test('size limits and signatures protect mobile merge',async()=>{const p={mobile:true};assert.throws(()=>validateMergeFiles([{size:20*1024**2},{size:20*1024**2}],p),/общий/);assert.throws(()=>validateMergeFiles([{size:1}],p),/2 до 20/);const a=await pdfFile('A');await assert.rejects(mergePDF([a,new File(['garbage'],'x.pdf')]),/Поддерживаются/);});
test('single PDF with 201 pages is rejected',async()=>{const p=await PDFDocument.create();for(let i=0;i<201;i++)p.addPage([100,100]);const f=new File([await p.save()],'many.pdf');await assert.rejects(mergePDF([f,await pdfFile('b')]),/200 страниц/)});
test('16-bit image cannot be merged without precision loss',async()=>{const p=await fixture('16bit.png');await assert.rejects(mergePDF([await pdfFile('a'),p],{convertImage:convert}),/16-битный/);});
test('iPhone HEIC is converted and mixed with PDF',async()=>{const r=await mergePDF([await fixture('sample.heic'),await fixture('pages.pdf')],{convertImage:convert});assert.equal(r.pages,3);assert.equal(r.parts[0].metadata.iccPreserved,true)});

test('merged PDF can be read by converter again with exact ASCII85 ICC',async()=>{
 const img=await fixture('tagged.png'),origin=await fixture('pdf-tagged.pdf');
 const merged=await mergePDF([img,await fixture('pages.pdf')],{convertImage:convert});
 const profile=await inspectPDFColor(merged.bytes);
 const original=await inspectPDFColor(await origin.arrayBuffer().then(x=>new Uint8Array(x)));
 assert.deepEqual(profile.icc,original.icc);assert.equal(profile.sourceMatched,true);
});
test('ASCII85 rejects malformed and excessive sequences',()=>{assert.deepEqual(decodeASCII85(new TextEncoder().encode('z~>')),new Uint8Array(4));assert.throws(()=>decodeASCII85(new TextEncoder().encode('uuuuu~>')));assert.throws(()=>decodeASCII85(new TextEncoder().encode('!~>')));assert.throws(()=>decodeASCII85(new TextEncoder().encode('!!!!z~>')));});
