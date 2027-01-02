import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fixtures as still,references} from './still-fixtures.mjs';
import {fixtures as vp8} from './vp8-fixtures.mjs';
import {pngICO,dibICO} from './ico-fixtures.mjs';
import {unzlibSync} from '../vendor/fflate/fflate.mjs';
import {makeBloodPNGPDF,eligibleStillPDF,checkStillPDF,nativeStillPDF,verifyPNGPDF,pilotStillPDF} from '../blood-lab/pngpdf/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {PDFDocument,PDFRef} from '../vendor/pdf-lib/pdf-lib.mjs';
const binary=await fs.readFile(new URL('../blood-lab/pngpdf/pngpdf.wasm',import.meta.url)),e=await makeBloodPNGPDF(binary),init=async name=>{assert.equal(name,'pngpdf');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const input=b=>Uint8Array.from(Buffer.from(b,'base64'));
const sha=b=>createHash('sha256').update(b).digest('hex');
async function compare(b,type,ref){
 const copy=b.slice(),m=checkStillPDF(b,type,policy,opts),r=nativeStillPDF(e,b,m);
 if(ref&&type==='WebP')assert.equal(sha(r.rgba),ref);
 const v=await verifyPNGPDF(r.bytes,m,r.rgba);assert.equal(v.samples,m.w*m.h*m.ch);
 const p=await pilotStillPDF(b,type,policy,opts,init);assert.equal(p.metadata.engine,'blood-still-pdf');assert.deepEqual(p.metadata.outputDpi,{x:96,y:96});assert.equal(p.metadata.iccPresent,!!m.icc);
 assert.deepEqual(p.bytes,r.bytes);assert.deepEqual(b,copy);
}
for(const [name,ref] of Object.entries(references))test('native PDF '+name+' exact source',async()=>{
 await compare(input(still[name]),name.startsWith('gif')?'GIF':'WebP',sha(unzlibSync(Buffer.from(ref,'base64'))));
});
for(const f of vp8)test('native PDF VP8 '+f.name+' decoded samples agree with libwebp',async()=>{
 await compare(input(f.input),'WebP',f.rgbaSHA256);
});
for(const color of [0,2,4,6])test('ICO PDF embedded PNG '+color+' exact source',async()=>{
 await compare(pngICO(63,41,color),'ICO');
});
for(const bits of [1,4,8,24,32])test('ICO PDF DIB '+bits+' bpp exact palette and mask',async()=>{
 await compare(dibICO(63,41,{bits}),'ICO');
});
test('256px DIB, quality 100, correct alpha, and no ICC invented',async()=>{
 const b=dibICO(256,256,{bits:32,mask:false}),r=await pilotStillPDF(b,'ICO',policy,{...opts,quality:1},init);
 assert.equal(r.metadata.iccPresent,false);assert.equal(r.metadata.pdfPage.pageWidth,192);
});
test('unsupported animation, metadata, mask contradiction and memory rejected',async()=>{
 for(const type of ['GIF','WebP','ICO']){assert(eligibleStillPDF({size:100},type,'PDF',opts,policy));assert(canTryBlood({size:100},type,'PDF',opts,policy));assert(!canTryBlood({size:100},type,'PDF',{quality:.75},policy));assert(!canTryBlood({size:9*1048576},type,'PDF',opts,policy));}
 for(const [name,type] of [['gif-animation','GIF'],['webp-animation','WebP']])assert.throws(()=>checkStillPDF(input(still[name]),type,policy,opts));
 for(const b of [pngICO(32,32,2,{icc:true}),pngICO(32,32,2,{dpi:true}),dibICO(32,32,{bits:32,conflict:true}),dibICO(32,32,{bits:32,zeroAlpha:true})])assert.throws(()=>checkStillPDF(b,'ICO',policy,opts));
 assert.throws(()=>checkStillPDF(input(still['gif-opaque']),'GIF',{...policy,budget:1},opts));
 await assert.rejects(pilotStillPDF(input(still['gif-opaque']),'GIF',policy,{...opts,remaining:1},init));
});
test('PDF image, mask and WebP reference tampering rejected',async()=>{
 const b=dibICO(63,41,{bits:32}),m=checkStillPDF(b,'ICO',policy,opts),r=nativeStillPDF(e,b,m),doc=await PDFDocument.load(r.bytes,{updateMetadata:false});
 for(const id of [4,6]){const data=doc.context.lookup(PDFRef.of(id)).getContents(),c=Buffer.from(r.bytes),i=c.indexOf(Buffer.from(data));assert(i>=0);c[i+3]^=1;await assert.rejects(verifyPNGPDF(c,m));}
 const f=vp8[0],w=input(f.input),mw=checkStillPDF(w,'WebP',policy,opts),rw=nativeStillPDF(e,w,mw);rw.rgba[0]^=1;await assert.rejects(verifyPNGPDF(rw.bytes,mw,rw.rgba),/сэмпл WebP/);
});
