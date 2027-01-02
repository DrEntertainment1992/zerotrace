import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fixtures,references} from './still-fixtures.mjs';
import {checkStillInput,pilotStill,makeBloodStill,verifyStillPNG,eligibleStill,checkGIF,checkWebP} from '../blood-lab/still/core.mjs';
import {parsePNG,decodeRows} from '../png-depth.mjs';
import {unzlibSync} from '../vendor/fflate/fflate.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/still/still.wasm',import.meta.url)),e=await makeBloodStill(binary),init=async key=>{assert.equal(key,'still');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const input=name=>new Uint8Array(Buffer.from(fixtures[name],'base64'));
test('real pinned still WASM has no imports and rejects altered binary',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.still_to_png,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodStill(b),/контрольная сумма/)});
for(const name of Object.keys(references))test('Blood matches independent Pillow RGBA '+name,async()=>{
 const b=input(name),copy=b.slice(),type=name.startsWith('gif')?'GIF':'WebP',m=checkStillInput(b,type,policy),r=await pilotStill(b,type,policy,opts,init),p=parsePNG(r.bytes),rows=decodeRows(p),ref=unzlibSync(Buffer.from(references[name],'base64'));
 assert.equal(r.metadata.engine,'blood-still');assert.equal(r.metadata.outputDepth,8);assert.equal(r.metadata.iccPresent,name==='webp-icc');assert.equal(r.metadata.outputDpi,null);assert.deepEqual(b,copy);
 assert.equal(ref.length,87*69*4);for(let y=0;y<69;y++)for(let x=0;x<87;x++){const i=(y*87+x)*4,j=y*rows.stride+1+x*m.ch;for(let k=0;k<3;k++)assert.equal(rows.raw[j+k],ref[i+k]);assert.equal(m.ch===4?rows.raw[j+3]:255,ref[i+3])}
 assert.equal(verifyStillPNG(r.bytes,m,ref).samples,87*69*m.ch);
});
test('reject animated GIF and WebP, lossy WebP, malformed blocks',()=>{
 for(const [name,type] of [['gif-animation','GIF'],['webp-animation','WebP'],['webp-lossy','WebP']])assert.throws(()=>checkStillInput(input(name),type,policy),/анимация|многокадровый|lossy/);
 const g=input('gif-opaque');assert.throws(()=>checkGIF(g.subarray(0,g.length-1)));
 const w=input('webp-rgb');assert.throws(()=>checkWebP(w.subarray(0,w.length-1)));
 const g2=input('gif-opaque');g2[12]=12;assert.throws(()=>checkGIF(g2),/пропорции/);
});
test('independent PNG verification detects altered decoded samples and ICC',async()=>{
 const b=input('webp-rgba'),m=checkStillInput(b,'WebP',policy),r=await pilotStill(b,'WebP',policy,opts,init),ref=unzlibSync(Buffer.from(references['webp-rgba'],'base64'));
 ref[0]^=1;assert.throws(()=>verifyStillPNG(r.bytes,m,ref),/сэмпл/);
 const ic=input('webp-icc'),p=checkStillInput(ic,'WebP',policy);assert.throws(()=>verifyStillPNG(r.bytes,p,ref),/ICC/);
});
test('resource gate and output cap, no alpha or metadata shortcut',async()=>{
 const b=input('gif-alpha');assert(eligibleStill({size:b.length},'GIF','PNG',opts,policy));assert(canTryBlood({size:b.length},'GIF','PNG',opts,policy));assert(canTryBlood({size:b.length},'WebP','PNG',opts,policy));assert(!canTryBlood({size:9*1048576},'WebP','PNG',opts,policy));assert(!canTryBlood({size:b.length},'GIF','PNG',{resize:100},policy));assert.throws(()=>checkStillInput(b,'GIF',{...policy,budget:20*1048576}),/памяти/);await assert.rejects(pilotStill(b,'GIF',policy,{...opts,remaining:1},init),/памяти|лимит результата/);
});
