import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {checkPNG8Input,pilotPNG8,makeBloodPNG8,verifyPNG8,eligiblePNG8} from '../blood-lab/png8/core.mjs';
import {parsePNG,decodeRows} from '../png-depth.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/png8/png8.wasm',import.meta.url)),e=await makeBloodPNG8(binary),init=async k=>{assert.equal(k,'png8');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
import {tiffFixture,bmpFixture} from './raster8-fixtures.mjs';
test('real pinned WASM has no imports and rejects altered binary',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.raster8_to_png,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodPNG8(b),/контрольная сумма/)});
for(const bits of [1,4,8,24])for(const top of [true,false])test('BMP '+bits+' bits '+(top?'top':'bottom')+' exact RGB and DPI',async()=>{
 const b=bmpFixture(127,93,{bits,top}),copy=b.slice(),m=checkPNG8Input(b,'BMP',policy),r=await pilotPNG8(b,'BMP',policy,opts,init),v=verifyPNG8(r.bytes,m),p=parsePNG(r.bytes),rows=decodeRows(p);
 assert.equal(v.samples,127*93*3);assert.equal(r.metadata.engine,'blood-png8');assert.equal(r.metadata.outputDepth,8);assert.equal(v.icc,null);assert(Math.abs(v.dpi.x-300)<.013);assert.deepEqual(b,copy);
 for(let y=0;y<93;y++)for(let x=0;x<127;x++){const i=y*rows.stride+1+x*3,idx=(x*3+y*7)%(2**bits);const rgb=bits===24?[(x*17+y*23)&255,(x*5+y*11)&255,(x*3+y*7)&255]:[(idx*37+41)&255,(idx*29+17)&255,(idx*13)&255];assert.deepEqual(Array.from(rows.raw.subarray(i,i+3)),rgb)}
});
for(const ch of [1,2,3,4])for(const le of [true,false])test('TIFF8 '+ch+' channels '+(le?'LE':'BE')+' exact alpha, samples and ICC',async()=>{
 const b=tiffFixture(127,93,{ch,le,predictor:le?2:1,comp:le?8:1}),copy=b.slice(),m=checkPNG8Input(b,'TIFF',policy),r=await pilotPNG8(b,'TIFF',policy,opts,init),v=verifyPNG8(r.bytes,m);
 assert.equal(v.samples,127*93*ch);assert.equal(r.metadata.engine,'blood-png8');assert.equal(r.metadata.outputDepth,8);assert.deepEqual(v.icc,m.icc);assert(Math.abs(v.dpi.x-300)<.013);assert.deepEqual(b,copy);
 const p=parsePNG(r.bytes),rows=decodeRows(p);for(let y=0;y<93;y++)for(let x=0;x<127;x++)for(let k=0;k<ch;k++)assert.equal(rows.raw[y*rows.stride+1+x*ch+k],(x*331+y*719+k*16395)&255);
});
test('absent BMP density and ICC stay absent; centimetres TIFF supported',async()=>{let b=bmpFixture(32,32,{dpi:false}),r=await pilotPNG8(b,'BMP',policy,opts,init);assert.equal(r.metadata.outputDpi,null);assert.equal(r.metadata.iccPresent,false);b=tiffFixture(32,32,{unit:3,profile:false});r=await pilotPNG8(b,'TIFF',policy,opts,init);assert.deepEqual(r.metadata.outputDpi,{x:762,y:508})});
test('reject unknown metadata, BMP compression/masks, malformed palettes, TIFF multipage/alpha and unusual orientation',()=>{
 for(const b of [bmpFixture(32,32,{compression:1}),bmpFixture(32,32,{bits:32})])assert.throws(()=>checkPNG8Input(b,'BMP',policy));
 let b=bmpFixture(32,32,{bits:4});b[57]=1;assert.throws(()=>checkPNG8Input(b,'BMP',policy),/альфа/);
 for(const cfg of [{orientation:6},{page:true},{ch:4,alpha:1},{extra:[320,3,[1,2,3]]},{comp:5},{unit:1}])assert.throws(()=>checkPNG8Input(tiffFixture(32,32,cfg),'TIFF',policy));
});
test('independent source verification rejects changed PNG sample or metadata',async()=>{const a=bmpFixture(32,32),m=checkPNG8Input(a,'BMP',policy),r=await pilotPNG8(a,'BMP',policy,opts,init);a[m.off]^=1;assert.throws(()=>verifyPNG8(r.bytes,m),/пиксель/);const other=bmpFixture(32,32,{dpi:false}),v=await pilotPNG8(other,'BMP',policy,opts,init);assert.throws(()=>verifyPNG8(v.bytes,m),/DPI/);});
test('resource gate and output cap',async()=>{let b=bmpFixture(32,32);assert(eligiblePNG8({size:b.length},'BMP','PNG',opts,policy));assert(canTryBlood({size:20*1048576},'BMP','PNG',opts,policy));assert(!canTryBlood({size:25*1048576},'BMP','PNG',opts,policy));assert(!canTryBlood({size:b.length},'BMP','PNG',{resize:100},policy));assert.throws(()=>checkPNG8Input(b,'BMP',{...policy,budget:20*1048576}),/памяти/);await assert.rejects(pilotPNG8(b,'BMP',policy,{...opts,remaining:1},init),/памяти|лимит результата/);});
