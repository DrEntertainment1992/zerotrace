import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {bmpFixture,tiffFixture} from './raster8-fixtures.mjs';
import {makeBloodPNGPDF,eligibleRasterPDF,checkRasterPDF,nativePNGPDF,verifyPNGPDF,pilotRasterPDF} from '../blood-lab/pngpdf/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {PDFDocument,PDFRef} from '../vendor/pdf-lib/pdf-lib.mjs';
const binary=await fs.readFile(new URL('../blood-lab/pngpdf/pngpdf.wasm',import.meta.url)),e=await makeBloodPNGPDF(binary),init=async name=>{assert.equal(name,'pngpdf');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
for(const bits of [1,4,8,24])for(const top of [true,false])test('BMP PDF '+bits+' bpp '+(top?'top':'bottom'),async()=>{
 const b=bmpFixture(127,93,{bits,top}),copy=b.slice(),m=checkRasterPDF(b,'BMP',policy,opts),r=await pilotRasterPDF(b,'BMP',policy,opts,init);
 assert.equal(r.metadata.engine,'blood-raster-pdf');assert.deepEqual(r.metadata.outputDpi,{x:300,y:200});assert.equal(r.metadata.iccPresent,false);assert.equal((await verifyPNGPDF(r.bytes,m)).samples,127*93*3);assert.deepEqual(b,copy);
});
for(const ch of [1,2,3,4])for(const le of [true,false])test('TIFF8 PDF '+ch+' channels '+(le?'LE':'BE'),async()=>{
 const b=tiffFixture(127,93,{ch,le,predictor:le?2:1,comp:le?8:1}),copy=b.slice(),m=checkRasterPDF(b,'TIFF',policy,opts),r=await pilotRasterPDF(b,'TIFF',policy,opts,init);
 assert.equal(r.metadata.engine,'blood-raster-pdf');assert.deepEqual(r.metadata.outputDpi,{x:300,y:200});assert.equal(r.metadata.iccPresent,ch>=3);assert.equal((await verifyPNGPDF(r.bytes,m)).samples,127*93*ch);assert.deepEqual(b,copy);
});
test('absent DPI, centimetres and quality 100',async()=>{
 const b=bmpFixture(32,32,{dpi:false}),r=await pilotRasterPDF(b,'BMP',policy,{...opts,quality:1},init);assert.equal(r.metadata.sourceDpi,null);assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});
 const t=tiffFixture(127,93,{unit:3}),v=await pilotRasterPDF(t,'TIFF',policy,opts,init);assert(Math.abs(v.metadata.outputDpi.x-762)<.06);assert(Math.abs(v.metadata.outputDpi.y-508)<.06);
});
test('strict route, fallback and resource gate',async()=>{
 for(const type of ['BMP','TIFF']){assert(eligibleRasterPDF({size:20*1048576},type,'PDF',opts,policy));assert(canTryBlood({size:20*1048576},type,'PDF',opts,policy));assert(!canTryBlood({size:25*1048576},type,'PDF',opts,policy));assert(!canTryBlood({size:10},type,'PDF',{quality:.75},policy));assert(!canTryBlood({size:10},type,'PDF',{resize:100},policy))}
 for(const cfg of [{orientation:6},{page:true},{ch:4,alpha:1},{comp:5},{extra:[320,3,[1,2,3]]}])assert.throws(()=>checkRasterPDF(tiffFixture(32,32,cfg),'TIFF',policy,opts));
 const b=bmpFixture(32,32);assert.throws(()=>checkRasterPDF(b,'BMP',{...policy,budget:20*1048576},opts));await assert.rejects(pilotRasterPDF(b,'BMP',policy,{...opts,remaining:1},init));
});
test('independent source verification rejects changed source and output streams',async()=>{
 const b=tiffFixture(127,93,{ch:4,comp:1}),m=checkRasterPDF(b,'TIFF',policy,opts),r=nativePNGPDF(e,b,m),doc=await PDFDocument.load(r,{updateMetadata:false});
 for(const id of [4,6,7]){const data=doc.context.lookup(PDFRef.of(id)).getContents(),c=Buffer.from(r),i=c.indexOf(Buffer.from(data));assert(i>=0);c[i+3]^=1;await assert.rejects(verifyPNGPDF(c,m));}
 b[m.offsets[0]]^=1;await assert.rejects(verifyPNGPDF(r,m),/сэмпл/);
});
