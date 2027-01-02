import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {makeBloodVP8,checkVP8,pilotVP8,nativeVP8} from '../blood-lab/vp8png/core.mjs';
import {parsePNG,decodeRows,pngICC} from '../png-depth.mjs';
import {jpegMetadata} from '../blood-lab/jpeg/png-convert.mjs';
import {fixtures} from './vp8-fixtures.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const expectedICC=jpegMetadata(await fs.readFile(new URL('./fixtures/tagged.jpg',import.meta.url))).icc;
const binary=await fs.readFile(new URL('../blood-lab/vp8png/vp8png.wasm',import.meta.url)),e=await makeBloodVP8(binary);
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576},init=async name=>{assert.equal(name,'vp8png');return e};
const fixture=f=>Uint8Array.from(Buffer.from(f.input,'base64'));
function rgba(bytes){const p=parsePNG(bytes),rows=decodeRows(p),a=new Uint8Array(p.width*p.height*4),ch=rows.ch;for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){const i=y*rows.stride+1+x*ch,j=(y*p.width+x)*4;a[j]=rows.raw[i];a[j+1]=rows.raw[i+1];a[j+2]=rows.raw[i+2];a[j+3]=ch===4?rows.raw[i+3]:255;}return a;}
test('native pinned wasm imports nothing and rejects altered module',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.still_to_png,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodVP8(b),/контрольная сумма/);});
for(const f of fixtures)test('independent libwebp rgba exact '+f.name,async()=>{
 const b=fixture(f),copy=b.slice(),r=await pilotVP8(b,policy,opts,init),p=parsePNG(r.bytes);
 assert.equal(r.metadata.engine,'blood-vp8');assert.equal(p.width,f.w);assert.equal(p.height,f.h);
 assert.equal(createHash('sha256').update(rgba(r.bytes)).digest('hex'),f.rgbaSHA256);
 assert.deepEqual(pngICC(p),f.icc?expectedICC:null);assert.equal(r.metadata.outputDpi,null);assert.deepEqual(b,copy);
});
test('reject mismatched RIFF, scaling, animated or unknown metadata and tight budgets',()=>{
 const b=fixture(fixtures.find(f=>f.name.startsWith('flat'))),c=b.slice();c[4]^=1;assert.throws(()=>checkVP8(c,policy),/RIFF/);
 const scaled=b.slice();scaled[27]|=0x40;assert.throws(()=>checkVP8(scaled,policy),/VP8/);
 const z=fixture(fixtures.find(f=>f.icc));z[20]|=2;assert.throws(()=>checkVP8(z,policy),/анимация/);
 assert.throws(()=>checkVP8(b,{...policy,budget:1}),/памяти/);
 assert(canTryBlood({size:b.length},'WebP','PNG',opts,policy));assert(!canTryBlood({size:b.length},'WebP','PNG',{resize:100},policy));
});
test('limit results and malformed alpha geometry',async()=>{
 const b=fixture(fixtures.find(f=>f.name.startsWith('alpha')));assert.throws(()=>checkVP8(b.slice(0,-1),policy),/RIFF/);
 await assert.rejects(pilotVP8(b,policy,{...opts,remaining:1},init),/памяти|лимит результата/);
});
