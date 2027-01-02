import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodICOD,eligibleICOD,checkICODInput,nativeICOD,verifyICODSource,verifyICODResult,pilotICOD} from '../blood-lab/icodecode/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {pngICO,dibICO} from './ico-fixtures.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/icodecode/icodecode.wasm'),e=await makeBloodICOD(binary),init=async name=>{assert.equal(name,'icodecode');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576},options=t=>({...opts,quality:t==='WebP'?1:.9});
test('native imports nothing and rejects altered WASM',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodICOD(b),/контрольная сумма/);});
for(const color of [0,2,4,6])for(const target of ['PNG','TIFF','WebP'])test('ICO embedded PNG '+color+' to '+target+' exact',async()=>{
 const b=pngICO(63,41,color),m=checkICODInput(b,target,policy,options(target)),r=nativeICOD(e,m);
 assert.equal(verifyICODResult(e,m,r),null);const result=await pilotICOD(b,target,policy,options(target),init);assert.equal(result.metadata.engine,'blood-ico-decode');assert.deepEqual(result.bytes,r.bytes);
});
for(const bits of [1,4,8,24,32])for(const target of ['PNG','TIFF','WebP'])test('ICO DIB '+bits+' bpp with AND mask to '+target,async()=>{
 const b=dibICO(63,41,{bits}),m=checkICODInput(b,target,policy,options(target)),r=nativeICOD(e,m);
 assert.equal(m.bits,bits);assert.equal(r.rgba[3],0);assert.equal(verifyICODResult(e,m,r),null);
 const result=await pilotICOD(b,target,policy,options(target),init);assert.deepEqual(result.bytes,r.bytes);
});
test('32-bit DIB uses explicit alpha and 256-byte directory dimension 0',async()=>{
 const b=dibICO(256,256,{bits:32,mask:false}),m=checkICODInput(b,'PNG',policy,opts),r=nativeICOD(e,m);assert.equal(m.width,256);assert.equal(r.rgba[3],50);assert.equal(verifyICODResult(e,m,r),null);
});
test('JPEG 90 preserves geometry and validates white matte for smooth ICO',async()=>{
 const b=dibICO(64,39,{bits:32,mask:false}),m=checkICODInput(b,'JPEG',policy,opts),r=nativeICOD(e,m),score=verifyICODResult(e,m,r);assert.ok(score.psnr>=30);const p=await pilotICOD(b,'JPEG',policy,opts,init);assert.equal(p.metadata.engine,'blood-ico-decode');
});
test('independent decode of native PNG output pixels, including 24/32-bit ICO',async()=>{
 await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
 const rgba=(b,format)=>ImageMagick.read(b,new MagickReadSettings({format}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
 const b=await get('./fixtures/sample.ico'),p=await pilotICOD(b,'PNG',policy,opts,init);assert.deepEqual(rgba(b,'ICO'),rgba(p.bytes,'PNG'));
 for(const bits of [24,32]){
  const b=dibICO(63,41,{bits}),p=await pilotICOD(b,'PNG',policy,opts,init),a=rgba(b,'ICO'),z=rgba(p.bytes,'PNG');
  // Compare visible colors and alpha (older codec can rewrite completely transparent RGB).
  assert.equal(a.length,z.length);
  for(let i=0;i<a.length;i+=4){assert.equal(a[i+3],z[i+3]);if(z[i+3])for(let k=0;k<3;k++)assert.equal(a[i+k],z[i+k])}
 }
});
test('metadata, unsupported modes, multi-entry, mask conflict and malformed directory guards',()=>{
 const b=dibICO(32,32,{bits:32});
 for(const t of ['PNG','TIFF','JPEG','WebP']){assert(eligibleICOD({size:b.length},'ICO',t,options(t),policy));assert(canTryBlood({size:b.length},'ICO',t,options(t),policy));}
 assert(!canTryBlood({size:b.length},'ICO','WebP',opts,policy));assert(!canTryBlood({size:b.length},'ICO','JPEG',{quality:.75},policy));
 assert.throws(()=>checkICODInput(pngICO(32,32,2,{icc:true}),'PNG',policy,opts),/ICC/);
 assert.throws(()=>checkICODInput(pngICO(32,32,2,{dpi:true}),'PNG',policy,opts),/DPI/);
 assert.throws(()=>checkICODInput(pngICO(32,32,2,{depth:16}),'PNG',policy,opts));
 assert.throws(()=>checkICODInput(dibICO(32,32,{bits:32,conflict:true}),'PNG',policy,opts),/конфликт/);
 assert.throws(()=>checkICODInput(dibICO(32,32,{bits:32,zeroAlpha:true}),'PNG',policy,opts),/нулевая/);
 assert.throws(()=>checkICODInput(dibICO(32,32,{bits:24,dpi:true}),'PNG',policy,opts));
 assert.throws(()=>checkICODInput(b,'PNG',{...policy,budget:1},opts),/лимит/);
 for(const idx of [4,6,14,18]){let v=b.slice();v[idx]^=1;assert.throws(()=>checkICODInput(v,'PNG',policy,opts));}
});
test('independent source verification rejects pixel/alpha tampering',()=>{
 for(const b of [dibICO(32,32),pngICO(32,32,6)]){
  const m=checkICODInput(b,'PNG',policy,opts),r=nativeICOD(e,m);r.rgba[3]^=1;assert.throws(()=>verifyICODSource(m,r.rgba),/пиксель|сэмпл/);
 }
});
