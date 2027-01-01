import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {MAX_BYTES,inspectJPEG,makeBloodJPEG,bloodDecode,diff} from '../blood-lab/jpeg/core.mjs';
import {initJPEGMagick,magickDecode} from '../blood-lab/jpeg/magick.mjs';
const binary=await fs.readFile(new URL('../blood-lab/jpeg/jpeg.wasm',import.meta.url));
const sample=await fs.readFile(new URL('../blood-lab/jpeg/sample.jpg',import.meta.url));
const e=await makeBloodJPEG(binary);
await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>fs.readFile(new URL('../vendor/magick/magick.wasm.part'+p,import.meta.url))))));
test('JPEG Lab real Blood decoder produces the same 1.92MP raw RGBA raster as the existing codec',()=>{
 const info=inspectJPEG(sample);assert.deepEqual(info,{width:1600,height:1200,progressive:false,tagged:false});
 const expected=magickDecode(sample,info);
 for(let i=0;i<3;i++){const r=bloodDecode(e,sample,info);assert.equal(r.pixels.length,7680000);assert.deepEqual(diff(expected,r.pixels),{exact:100,over2:0,mean:0,max:0,alpha:0});}
});
test('JPEG Lab detects profile-bearing input and measures raw JPEG differences without assuming exactness',async()=>{
 const b=await fs.readFile(new URL('./fixtures/tagged.jpg',import.meta.url));
 const info=inspectJPEG(b);assert.equal(info.tagged,true);
 const r=bloodDecode(e,b,info);const d=diff(r.pixels,magickDecode(b,info));
 assert.equal(d.alpha,0);assert.ok(d.mean<2);assert.ok(r.pixels.length===info.width*info.height*4);
});
test('JPEG Lab validates compressed size, dimensions, format, module and decode errors',async()=>{
 assert.throws(()=>inspectJPEG(new Uint8Array(MAX_BYTES+1)),/8 МиБ/);
 assert.throws(()=>inspectJPEG(new Uint8Array(20)),/JPEG/);
 const tooLarge=Buffer.from(sample);
 const sof=tooLarge.indexOf(Buffer.from([255,192]));assert.ok(sof>0);tooLarge.writeUInt16BE(9000,sof+5);assert.throws(()=>inspectJPEG(tooLarge),/4 Мп/);
 const tampered=Buffer.from(binary);tampered[11]^=1;await assert.rejects(makeBloodJPEG(tampered),/контрольная сумма/);
 assert.throws(()=>bloodDecode(e,sample,{width:1601,height:1200}),/декодировать/);
});
test('JPEG Lab batch reuses both actual decoders, sums codec times and weights pixel comparisons',async()=>{
 const {validateBatch,runBatch}=await import('../blood-lab/jpeg/batch.mjs');
 const tagged=await fs.readFile(new URL('./fixtures/tagged.jpg',import.meta.url));
 const files=[{name:'a.jpg',size:sample.length},{name:'b.jpg',size:tagged.length},{name:'c.jpg',size:sample.length}];
 let saved=null,initB=0,initM=0;
 const options={read:async f=>f.name==='b.jpg'?tagged:sample,initBlood:async()=>{if(saved)return {exports:saved,ms:0};initB++;saved=await makeBloodJPEG(binary);return {exports:saved,ms:20};},
 initMagick:async()=>({ms:++initM===1?10:0}),decodeMagick:magickDecode};
 const r=await runBatch(validateBatch(files),options);
 assert.equal(r.rows.length,3);assert.equal(r.bloodInit,20);assert.equal(r.magickInit,10);
 assert.equal(r.rows[0].comparison.exact,100);assert.equal(r.rows[1].tagged,true);assert.equal(r.rows[2].comparison.exact,100);
 assert.equal(r.pixelCount,3840000+inspectJPEG(tagged).width*inspectJPEG(tagged).height);
 assert.equal(r.bloodTotal,r.rows.reduce((a,b)=>a+b.blood,0));
 const second=await runBatch(validateBatch(files),options);
 assert.equal(second.bloodInit,0);assert.equal(second.magickInit,0);assert.equal(initB,1);assert.deepEqual(second.comparison,r.comparison);
 assert.equal(validateBatch([],true).length,5);
 assert.throws(()=>validateBatch(Array(9).fill(files[0])),/8 файлов/);
 assert.throws(()=>validateBatch(Array(5).fill({size:MAX_BYTES})),/32 МиБ/);
 assert.throws(()=>validateBatch([{size:MAX_BYTES+1}]),/8 МиБ/);
});
