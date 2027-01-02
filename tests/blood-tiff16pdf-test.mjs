import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fixture} from './tiff16-fixtures.mjs';
import {makeBloodPNGPDF,checkRasterPDF,nativePNGPDF,verifyPNGPDF,pilotRasterPDF} from '../blood-lab/pngpdf/core.mjs';
import {PDFDocument,PDFRef,PDFName} from '../vendor/pdf-lib/pdf-lib.mjs';
const binary=await fs.readFile(new URL('../blood-lab/pngpdf/pngpdf.wasm',import.meta.url)),e=await makeBloodPNGPDF(binary),init=async name=>{assert.equal(name,'pngpdf');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
for(const ch of [1,2,3,4])for(const le of [true,false])for(const comp of [1,8])test('TIFF16 PDF exact '+ch+' channels '+(le?'LE':'BE')+' compression '+comp,async()=>{
 const b=fixture(127,93,{ch,le,predictor:comp===8?2:1,comp}),copy=b.slice(),m=checkRasterPDF(b,'TIFF',policy,opts),r=await pilotRasterPDF(b,'TIFF',policy,opts,init);
 assert.equal(r.metadata.engine,'blood-tiff16-pdf');assert.equal(r.metadata.sourceDepth,16);assert.equal(r.metadata.outputDepth,16);assert.deepEqual(r.metadata.outputDpi,{x:300,y:200});assert.equal(r.metadata.iccPresent,ch>=3);
 assert.equal((await verifyPNGPDF(r.bytes,m)).samples,127*93*ch);assert.deepEqual(b,copy);
 const doc=await PDFDocument.load(r.bytes,{updateMetadata:false}),n=PDFName.of,x=doc.context.lookup(PDFRef.of(4));assert.equal(x.dict.get(n('BitsPerComponent')).toString(),'16');
 if(m.alpha){const a=doc.context.lookup(PDFRef.of(m.icc?7:6));assert.equal(a.dict.get(n('BitsPerComponent')).toString(),'16');}
});
test('TIFF16 physical size and untagged fallback',async()=>{
 const b=fixture(127,93,{unit:3,profile:false}),r=await pilotRasterPDF(b,'TIFF',policy,{...opts,quality:1},init);
 assert.equal(r.metadata.iccPresent,false);assert(Math.abs(r.metadata.outputDpi.x-762)<.06);assert(Math.abs(r.metadata.outputDpi.y-508)<.06);
 const a=await pilotRasterPDF(fixture(64,32,{dpi:false,profile:false}),'TIFF',policy,opts,init);assert.deepEqual(a.metadata.outputDpi,{x:96,y:96});assert.equal(a.metadata.sourceDpi,null);
});
test('TIFF16 rejects unsupported and resource limits',async()=>{
 for(const cfg of [{orientation:6},{page:true},{ch:4,alpha:1},{comp:5},{extra:[320,3,[1,2,3]]},{unit:1}])assert.throws(()=>checkRasterPDF(fixture(32,32,cfg),'TIFF',policy,opts));
 const b=fixture(32,32);assert.throws(()=>checkRasterPDF(b,'TIFF',{...policy,budget:20*1048576},opts));await assert.rejects(pilotRasterPDF(b,'TIFF',policy,{...opts,remaining:1},init));
});
test('corrupt color, alpha, profile and source samples rejected',async()=>{
 const b=fixture(64,32,{ch:4,comp:1}),m=checkRasterPDF(b,'TIFF',policy,opts),r=nativePNGPDF(e,b,m),doc=await PDFDocument.load(r,{updateMetadata:false});
 for(const id of [4,6,7]){const data=doc.context.lookup(PDFRef.of(id)).getContents(),c=Buffer.from(r),i=c.indexOf(Buffer.from(data));assert(i>=0);c[i+3]^=1;await assert.rejects(verifyPNGPDF(c,m));}
 b[m.offsets[0]]^=1;await assert.rejects(verifyPNGPDF(r,m),/сэмпл/);
});
