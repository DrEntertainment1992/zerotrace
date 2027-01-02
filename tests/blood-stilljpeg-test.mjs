import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fixtures as still,references} from './still-fixtures.mjs';
import {fixtures as vp8} from './vp8-fixtures.mjs';
import {unzlibSync} from '../vendor/fflate/fflate.mjs';
import {makeBloodStillJPEG,eligibleStillJPEG,checkStillJPEG,nativeStillJPEG,pilotStillJPEG,verifyStillRGBA} from '../blood-lab/stilljpeg/core.mjs';
import {scoreJPEG} from '../blood-lab/rasterjpeg/core.mjs';
import {bloodDecode,inspectJPEG} from '../blood-lab/jpeg/core.mjs';
import {jpegMetadata} from '../blood-lab/jpeg/png-convert.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/stilljpeg/stilljpeg.wasm',import.meta.url)),e=await makeBloodStillJPEG(binary);
const init=async k=>{assert.equal(k,'stilljpeg');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const input=b=>Uint8Array.from(Buffer.from(b,'base64'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const expectedICC=jpegMetadata(await fs.readFile(new URL('./fixtures/tagged.jpg',import.meta.url))).icc;
test('native imports nothing and rejects altered WASM',async()=>{
 assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);
 assert.equal(typeof e.still_to_jpeg,'function');const bad=Uint8Array.from(binary);bad[0]^=1;await assert.rejects(makeBloodStillJPEG(bad),/контрольная сумма/);
});
async function compare(b,type,ref,icc){
 const copy=b.slice(),m=checkStillJPEG(b,type,policy,opts),r=nativeStillJPEG(e,b,m),j=jpegMetadata(r.bytes);
 assert.equal(sha(r.rgba),ref);verifyStillRGBA(m,r.rgba);assert.deepEqual(j.icc,icc);assert.equal(j.dpi,null);assert.equal(j.width,m.width);assert.equal(j.height,m.height);assert.deepEqual(b,copy);
 const score=scoreJPEG(r.rgba,bloodDecode(e,r.bytes,inspectJPEG(r.bytes)).pixels);
 if(score.psnr>=30&&score.max<=120){const result=await pilotStillJPEG(b,type,policy,opts,init);assert.equal(result.metadata.engine,'blood-still-jpeg');assert.deepEqual(result.bytes,r.bytes);}
 else await assert.rejects(pilotStillJPEG(b,type,policy,opts,init),/качества/);
 return score;
}
for(const [name,ref] of Object.entries(references))test('direct native JPEG preserves independent Pillow source '+name,async()=>{
 const b=input(still[name]),type=name.startsWith('gif')?'GIF':'WebP',m=checkStillJPEG(b,type,policy);
 await compare(b,type,sha(unzlibSync(Buffer.from(ref,'base64'))),m.icc);
});
for(const f of vp8)test('direct native JPEG decodes independent libwebp source '+f.name,async()=>{
 await compare(input(f.input),'WebP',f.rgbaSHA256,f.icc?expectedICC:null);
});
test('GIF validation rejects altered palette sample',()=>{
 const b=input(still['gif-alpha']),m=checkStillJPEG(b,'GIF',policy),r=nativeStillJPEG(e,b,m);r.rgba[0]^=1;assert.throws(()=>verifyStillRGBA(m,r.rgba),/цвет или альфа/);
});
test('strict route eligibility, unsupported input and resource limits',async()=>{
 const b=input(still['gif-opaque']);
 for(const type of ['GIF','WebP']){
  assert(eligibleStillJPEG({size:100},type,'JPEG',opts,policy));assert(canTryBlood({size:100},type,'JPEG',opts,policy));
  assert(!canTryBlood({size:100},type,'JPEG',{quality:.8},policy));assert(!canTryBlood({size:100},type,'JPEG',{resize:100},policy));
  assert(!canTryBlood({size:9*1048576},type,'JPEG',opts,policy));
 }
 for(const [name,type] of [['gif-animation','GIF'],['webp-animation','WebP']]) assert.throws(()=>checkStillJPEG(input(still[name]),type,policy));
 assert.throws(()=>checkStillJPEG(b.subarray(0,b.length-1),'GIF',policy));
 assert.throws(()=>checkStillJPEG(b,'GIF',{...policy,budget:1}),/памяти/);
 await assert.rejects(pilotStillJPEG(b,'GIF',policy,{...opts,remaining:1},init),/памяти|лимит результата/);
});
