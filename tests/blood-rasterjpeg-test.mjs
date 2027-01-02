import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodRasterJPEG,eligibleRasterJPEG,checkRasterJPEG,nativeRasterJPEG,verifyRasterRGBA,scoreJPEG,pilotRasterJPEG} from '../blood-lab/rasterjpeg/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {jpegMetadata} from '../blood-lab/jpeg/png-convert.mjs';
import {bloodDecode,inspectJPEG} from '../blood-lab/jpeg/core.mjs';
import {tiffFixture,bmpFixture} from './raster8-fixtures.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {convertMagick} from '../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/rasterjpeg/rasterjpeg.wasm'),e=await makeBloodRasterJPEG(binary);
const init=async k=>{assert.equal(k,'rasterjpeg');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
test('real pinned native module, no imports, altered WASM rejected',async()=>{
 assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);
 assert.equal(typeof e.raster8_to_jpeg,'function');let bad=Uint8Array.from(binary);bad[0]^=1;await assert.rejects(makeBloodRasterJPEG(bad),/контрольная сумма/);
});
for(const bits of [1,4,8,24])for(const top of [true,false])test('BMP direct JPEG '+bits+' bpp '+(top?'top':'bottom')+' exact source pixels',()=>{
 const b=bmpFixture(127,93,{bits,top}),m=checkRasterJPEG(b,'BMP',policy,opts),r=nativeRasterJPEG(e,b,m),j=jpegMetadata(r.bytes);
 assert.equal(verifyRasterRGBA(m,r.rgba),127*93*3);assert.equal(j.width,127);assert.equal(j.height,93);assert.equal(j.icc,null);assert.deepEqual(j.dpi,{x:300,y:200});
});
for(const ch of [1,2,3,4])for(const le of [true,false])test('TIFF8 '+ch+' channels '+(le?'LE':'BE')+' direct decode and JPEG metadata',()=>{
 const b=tiffFixture(127,93,{ch,le,predictor:le?2:1,comp:le?8:1}),m=checkRasterJPEG(b,'TIFF',policy,opts),r=nativeRasterJPEG(e,b,m),j=jpegMetadata(r.bytes);
 assert.equal(verifyRasterRGBA(m,r.rgba),127*93*ch);
 assert.deepEqual(j.icc,m.icc);assert.deepEqual(j.dpi,{x:300,y:200});
 const decoded=bloodDecode(e,r.bytes,inspectJPEG(r.bytes));assert.equal(decoded.pixels.length,127*93*4);
 // Low-score artificial high-frequency patterns are eligible for fallback,
 // but alpha must be evaluated using precisely the white-matte reference.
 assert.ok(Number.isFinite(scoreJPEG(r.rgba,decoded.pixels).psnr));
});
test('production fixture accepted with exact ICC and density',async()=>{
 for(const [name,type] of [['sample.bmp','BMP'],['tagged.tiff','TIFF']]){
  const b=await get('./fixtures/'+name),copy=Buffer.from(b),r=await pilotRasterJPEG(b,type,policy,opts,init);
  assert.equal(r.metadata.engine,'blood-raster-jpeg');assert.equal(r.metadata.profileBytes,type==='TIFF'?588:0);
  assert.deepEqual(r.metadata.outputDpi,type==='TIFF'?{x:300,y:200}:{x:96,y:96});assert.deepEqual(b,copy);
 }
});
test('native quality independently measured against existing encoder, same raw input',async()=>{
 await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
 const rgba=(b,format)=>ImageMagick.read(b,new MagickReadSettings({format}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
 for(const [name,type] of [['sample.bmp','BMP'],['tagged.tiff','TIFF']]){
  const b=await get('./fixtures/'+name),m=checkRasterJPEG(b,type,policy,opts),native=await pilotRasterJPEG(b,type,policy,opts,init),old=convertMagick(b,type,'JPEG',opts,policy);
  const reference=rgba(b,type),a=scoreJPEG(reference,rgba(native.bytes,'JPEG')),z=scoreJPEG(reference,rgba(old.bytes,'JPEG'));
  assert.ok(a.psnr>=30&&a.psnr>=z.psnr-1,JSON.stringify({a,z}));
  assert.deepEqual(native.metadata.outputDpi,old.metadata.outputDpi);
 }
});
test('absent density/profile, fractional density unsupported, invalid pixel verification',async()=>{
 const b=bmpFixture(32,32,{dpi:false}),m=checkRasterJPEG(b,'BMP',policy,opts),r=nativeRasterJPEG(e,b,m);
 assert.equal(jpegMetadata(r.bytes).dpi,null);assert.equal(jpegMetadata(r.bytes).icc,null);
 r.rgba[0]^=1;assert.throws(()=>verifyRasterRGBA(m,r.rgba),/пиксель/);
 const bad=bmpFixture(32,32),d=new DataView(bad.buffer);d.setInt32(38,11825,true);
 assert.throws(()=>checkRasterJPEG(bad,'BMP',policy),/DPI/);
});
test('guardrails for TIFF16, unsupported layouts, memory, resizing and quality',()=>{
 assert(eligibleRasterJPEG({size:100},'TIFF','JPEG',opts,policy));assert(canTryBlood({size:100},'BMP','JPEG',opts,policy));
 assert(!canTryBlood({size:100},'BMP','JPEG',{quality:.8},policy));assert(!canTryBlood({size:100},'TIFF','JPEG',{resize:100},policy));
 assert.throws(()=>checkRasterJPEG(bmpFixture(32,32,{bits:32}),'BMP',policy));assert.throws(()=>checkRasterJPEG(tiffFixture(32,32,{ch:4,alpha:1}),'TIFF',policy));
 assert.throws(()=>checkRasterJPEG(tiffFixture(32,32,{orientation:6}),'TIFF',policy));assert.throws(()=>checkRasterJPEG(bmpFixture(32,32),'BMP',{...policy,budget:1}),/памяти/);
});
test('conservative quality gate refuses noisy palette and output limits',async()=>{
 const b=bmpFixture(127,93,{bits:8});
 const m=checkRasterJPEG(b,'BMP',policy,opts),r=nativeRasterJPEG(e,b,m),score=scoreJPEG(r.rgba,bloodDecode(e,r.bytes,inspectJPEG(r.bytes)).pixels);
 assert.ok(score.psnr<30);await assert.rejects(pilotRasterJPEG(b,'BMP',policy,opts,init),/качества/);
 await assert.rejects(pilotRasterJPEG(b,'BMP',policy,{...opts,remaining:1},init),/памяти|лимит результата/);
});
