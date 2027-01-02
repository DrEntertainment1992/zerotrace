import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {hdrFixture} from './hdrpdf-fixtures.mjs';
import {makeBloodPNGPDF,checkHDRPNGPDF,nativePNGPDF,verifyPNGPDF,pilotPNGPDF} from '../blood-lab/pngpdf/core.mjs';
import {parsePNG,decodeRows,pngICC,dpiOf,export16PDF} from '../png-depth.mjs';
import {PDFDocument,PDFRef,PDFName} from '../vendor/pdf-lib/pdf-lib.mjs';
const binary=await fs.readFile(new URL('../blood-lab/pngpdf/pngpdf.wasm',import.meta.url)),e=await makeBloodPNGPDF(binary),init=async name=>{assert.equal(name,'pngpdf');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
for(const primaries of [1,9,12])for(const transfer of [16,18])for(const alpha of [false,true])test('HDR PDF native exact '+primaries+'/'+transfer+' '+(alpha?'RGBA':'RGB'),async()=>{
 const b=hdrFixture(127,93,{primaries,transfer,alpha,noise:alpha}),copy=Buffer.from(b),m=checkHDRPNGPDF(b,policy,opts),r=await pilotPNGPDF(b,policy,opts,init);
 assert.equal(r.metadata.engine,'blood-hdr-png16-pdf');assert.equal(r.metadata.outputDepth,16);assert.equal(r.metadata.pdfHDRArchive,true);assert.equal(r.metadata.iccPreserved,true);assert.equal(r.hdr,true);assert.deepEqual(r.metadata.outputDpi,{x:300,y:200});
 assert.equal((await verifyPNGPDF(r.bytes,m)).samples,127*93*m.ch);assert.deepEqual(b,copy);
 const p=parsePNG(m.archive),orig=parsePNG(b);assert.deepEqual(decodeRows(p).raw,decodeRows(orig).raw);assert.deepEqual(pngICC(p),pngICC(orig));assert.deepEqual(dpiOf(p),dpiOf(orig));
 for(const tag of ['cICP','mDCv','cLLi'])assert.deepEqual(Buffer.from(p.list.find(x=>x.type===tag).data),Buffer.from(orig.list.find(x=>x.type===tag).data));
 assert(!p.list.some(x=>['eXIf','tEXt','iTXt','zTXt'].includes(x.type)));
});
test('native HDR takes EXIF-only density, strips EXIF and text',async()=>{
 const b=hdrFixture(127,93,{dpi:false}),m=checkHDRPNGPDF(b,policy,opts),r=await pilotPNGPDF(b,policy,opts,init);assert.deepEqual(r.metadata.outputDpi,{x:300,y:200});assert(Math.abs(dpiOf(parsePNG(m.archive)).x-300)<.013);assert(!parsePNG(m.archive).list.some(x=>x.type==='eXIf'));
});
test('cICP-only SDR sRGB declaration is assigned matching ICC, not relabelled HDR',async()=>{
 const b=hdrFixture(64,32,{primaries:1,transfer:13,profile:false,dpi:false,exifDpi:false}),r=await pilotPNGPDF(b,policy,opts,init);assert.equal(r.hdr,false);assert.equal(r.metadata.iccPreserved,null);assert.equal(r.metadata.pdfHDRArchive,true);assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});
});
test('unsupported HDR no ICC, orientation, transparency key and memory gate unchanged',async()=>{
 for(const b of [hdrFixture(64,32,{profile:false}),hdrFixture(64,32,{orientation:6}),hdrFixture(64,32,{extra:[['tRNS',new Uint8Array(6)]]}),hdrFixture(64,32,{primaries:99})])assert.throws(()=>checkHDRPNGPDF(b,policy,opts));
 const b=hdrFixture(64,32);assert.throws(()=>checkHDRPNGPDF(b,{...policy,budget:1},opts),/памяти/);await assert.rejects(pilotPNGPDF(b,policy,{...opts,remaining:1},init));
});
test('tampered original PNG attachment, profile, image or mask rejected',async()=>{
 const b=hdrFixture(64,32,{alpha:true}),m=checkHDRPNGPDF(b,policy,opts),r=nativePNGPDF(e,b,m),doc=await PDFDocument.load(r,{updateMetadata:false});
 for(const id of [4,6,7,9]){const data=doc.context.lookup(PDFRef.of(id)).getContents(),c=Buffer.from(r),i=c.indexOf(Buffer.from(data));assert(i>=0);c[i+3]^=1;await assert.rejects(verifyPNGPDF(c,m));}
});
