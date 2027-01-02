import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodJPEGPDF,eligibleJPEGPDF,checkJPEGPDF,nativeJPEGPDF,verifyJPEGPDF,pilotJPEGPDF,sanitizedJPEG} from '../blood-lab/jpegpdf/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {PDFDocument,PDFName,PDFRef} from '../vendor/pdf-lib/pdf-lib.mjs';
import {inspectPDFColor} from '../pdf-color.js';
import {makeBloodJPEG,bloodDecode} from '../blood-lab/jpeg/core.mjs';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/jpegpdf/jpegpdf.wasm'),e=await makeBloodJPEGPDF(binary),init=async name=>{assert.equal(name,'jpegpdf');return e};
const decoder=await makeBloodJPEG(await get('../blood-lab/jpeg/jpeg.wasm'));
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const tagged=await get('./fixtures/tagged.jpg');
function withOrientation(b,o){const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(o,24);return Buffer.concat([b.subarray(0,2),Buffer.from([255,225,0,34]),ex,b.subarray(2)]);}
function comment(b,s){const a=Buffer.from(s),h=Buffer.from([255,254,0,0]);h.writeUInt16BE(a.length+2,2);return Buffer.concat([b.subarray(0,2),h,a,b.subarray(2)]);}
test('native imports nothing and rejects altered WASM',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodJPEGPDF(b),/контрольная сумма/);});
for(let o=1;o<=8;o++)test('PDF orientation '+o+' exact compressed JPEG and ICC, swapped DPI',async()=>{
 const b=withOrientation(tagged,o),copy=Buffer.from(b),m=checkJPEGPDF(b,policy,opts),pdf=nativeJPEGPDF(e,b,m),v=await verifyJPEGPDF(pdf,m);
 assert.equal(m.orientation,o);assert.deepEqual(m.sourceDpi,o>=5?{x:200,y:300}:{x:300,y:200});
 assert.equal(v.pageWidth,o>=5?28.8:33.6);assert.equal(v.pageHeight,o>=5?33.6:28.8);
 const doc=await PDFDocument.load(pdf,{updateMetadata:false}),jpg=doc.context.lookup(PDFRef.of(4)).getContents(),profile=doc.context.lookup(PDFRef.of(6)).getContents();
 assert.deepEqual(jpg,m.jpeg);assert.deepEqual(profile,m.icc);assert.deepEqual(bloodDecode(decoder,b).pixels,bloodDecode(decoder,jpg).pixels);
 const res=await pilotJPEGPDF(b,policy,opts,init);assert.equal(res.metadata.engine,'blood-jpeg-pdf');assert.deepEqual(b,copy);
});
for(const f of ['gradient-127x93-s0-p0-q90.jpg','gradient-127x93-s2-p1-q90.jpg','gray-127x93-p0.jpg','gray-127x93-p1.jpg','noise-127x93-s2-p0-q90.jpg'])test('JPEG '+f+' compressed samples unchanged',async()=>{
 const b=await get('./fixtures/blood-pilot/'+f),m=checkJPEGPDF(b,policy,opts),pdf=await pilotJPEGPDF(b,policy,opts,init);
 const doc=await PDFDocument.load(pdf.bytes,{updateMetadata:false}),jpg=doc.context.lookup(PDFRef.of(4)).getContents();
 assert.deepEqual(jpg,m.jpeg);assert.deepEqual(bloodDecode(decoder,b).pixels,bloodDecode(decoder,jpg).pixels);
 assert.equal(doc.context.lookup(PDFRef.of(4)).dict.get(PDFName.of('ColorSpace')).toString(),m.icc?'[ /ICCBased 6 0 R ]':m.components===1?'/DeviceGray':'/DeviceRGB');
});
test('comment and EXIF metadata removed; standard ICC remains discoverable',async()=>{
 const b=comment(withOrientation(tagged,6),'ZERO_PRIVATE_TEST_GPS_51.12345'),m=checkJPEGPDF(b,policy,opts),r=await pilotJPEGPDF(b,policy,opts,init);
 assert(!Buffer.from(r.bytes).includes(Buffer.from('ZERO_PRIVATE_TEST_GPS_51.12345')));assert(!Buffer.from(m.jpeg).includes(Buffer.from('Exif\0\0')));
 assert.deepEqual((await inspectPDFColor(r.bytes)).icc,m.icc);
});
test('density not invented for source, physical PDF default 96 and cm precision',async()=>{
 const b=Buffer.from(tagged);b[13]=0;b.writeUInt16BE(1,14);b.writeUInt16BE(1,16);const m=checkJPEGPDF(b,policy,opts),r=await pilotJPEGPDF(b,policy,opts,init);
 assert.equal(m.sourceDpi,null);assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});assert.equal(r.metadata.pdfPage.pageWidth,105);
 const c=Buffer.from(tagged);c[13]=2;c.writeUInt16BE(118,14);c.writeUInt16BE(79,16);const p=await pilotJPEGPDF(c,policy,opts,init);assert.deepEqual(p.metadata.sourceDpi,{x:299.72,y:200.66});assert.ok(Math.abs(p.metadata.outputDpi.x-299.72)<=.06);
});
test('quality, orientation, metadata, size, malformed JPEG and aspect guardrails',async()=>{
 assert(eligibleJPEGPDF({size:100},'JPEG','PDF',opts,policy));assert(canTryBlood({size:100},'JPEG','PDF',opts,policy));assert(canTryBlood({size:100},'JPEG','PDF',{quality:1},policy));
 assert(!canTryBlood({size:100},'JPEG','PDF',{quality:.75},policy));assert(!canTryBlood({size:100},'JPEG','PDF',{resize:100},policy));
 assert.throws(()=>checkJPEGPDF(tagged,policy,{quality:.75}),/режим/);
 const u=Buffer.from(tagged);u[13]=0;u.writeUInt16BE(2,14);u.writeUInt16BE(1,16);assert.throws(()=>checkJPEGPDF(u,policy,opts),/соотношение/);
 assert.throws(()=>checkJPEGPDF(Buffer.concat([tagged,Buffer.from([1])]),policy,opts));
 assert.throws(()=>checkJPEGPDF(tagged,{...policy,budget:1},opts),/памяти/);
 await assert.rejects(pilotJPEGPDF(tagged,policy,{...opts,remaining:1},init));
});
test('PDF verifier detects altered xref, compressed stream, ICC and matrix',async()=>{
 const m=checkJPEGPDF(tagged,policy,opts),pdf=nativeJPEGPDF(e,tagged,m);
 let c=Buffer.from(pdf),i=c.indexOf(Buffer.from('0000000000 65535 f '));c[i+24]^=1;await assert.rejects(verifyJPEGPDF(c,m),/xref|смещение/);
 c=Buffer.from(pdf);i=c.indexOf(Buffer.from(m.jpeg));assert(i>=0);c[i+25]^=1;await assert.rejects(verifyJPEGPDF(c,m),/JPEG-поток/);
 c=Buffer.from(pdf);i=c.indexOf(Buffer.from(m.icc));assert(i>=0);c[i+50]^=1;await assert.rejects(verifyJPEGPDF(c,m),/ICC/);
 c=Buffer.from(pdf);i=c.indexOf(Buffer.from('33.600 0.000'));c[i]=52;await assert.rejects(verifyJPEGPDF(c,m),/матрица/);
});
