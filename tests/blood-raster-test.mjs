import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodRaster,nativeBloodPNG,encodeBloodPNG,compressBloodICC} from '../blood-lab/raster/core.mjs';
import {makeBloodJPEG,diff} from '../blood-lab/jpeg/core.mjs';
import {bloodPNG,orientXY} from '../blood-lab/jpeg/png-convert.mjs';
import {parsePNG,pngICC,dpiOf,decodeRows} from '../png-depth.mjs';
import {unzlibSync} from '../vendor/fflate/fflate.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {checkPilotJPEG,pilotPNG} from '../blood-jpeg-pilot.mjs';
import {createBloodBatch} from '../blood-jpeg-client.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {convertMagick} from '../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const get=(p)=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/raster/raster.wasm'),e=await makeBloodRaster(binary),old=await makeBloodJPEG(await get('../blood-lab/jpeg/jpeg.wasm'));
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576};
const opts={quality:.9,resize:0,remaining:100*1048576};
await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
const readRGBA=b=>ImageMagick.read(b,new MagickReadSettings({format:'PNG'}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
const eqPixels=(a,b)=>assert.deepEqual(diff(readRGBA(a),readRGBA(b)),{exact:100,over2:0,mean:0,max:0,alpha:0});
test('pinned Blood raster module exports encoder, decoder, ICC compression and has no imports',async()=>{
 const m=await WebAssembly.compile(binary);assert.equal(WebAssembly.Module.imports(m).length,0);
 for(const k of ['decode_jpeg','encode_png','compress_icc'])assert.equal(typeof e[k],'function');
 const bad=binary.slice();bad[bad.length-1]^=1;await assert.rejects(makeBloodRaster(bad),/контрольная сумма/);
});
test('all eight orientations reproduce exact 8-bit RGBA and gray layout',()=>{
 const w=3,h=2,pixels=Uint8Array.from({length:w*h*4},(_,i)=>i%4===3?255:(i*17)%256);
 for(let o=1;o<=8;o++){
  const p=parsePNG(encodeBloodPNG(e,pixels,w,h,o).bytes),r=decodeRows(p);
  assert.equal(p.width,o>=5?h:w);assert.equal(p.height,o>=5?w:h);assert.equal(p.color,2);
  for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
   const [sx,sy]=orientXY(x,y,w,h,o);assert.deepEqual(r.raw.slice(y*r.stride+1+x*3,y*r.stride+4+x*3),pixels.slice((sy*w+sx)*4,(sy*w+sx)*4+3));
  }
  const gray=pixels.map((v,i)=>i%4===3?255:pixels[i-i%4]);
  const q=parsePNG(encodeBloodPNG(e,gray,w,h,o,true).bytes),r2=decodeRows(q);assert.equal(q.color,0);
  for(let y=0;y<q.height;y++)for(let x=0;x<q.width;x++){const [sx,sy]=orientXY(x,y,w,h,o);assert.equal(r2.raw[y*r2.stride+1+x],gray[(sy*w+sx)*4]);}
 }
});
test('ICC compressed entirely by Blood decompresses byte-for-byte; invalid data rejected',()=>{
 const icc=standardSRGB();assert.deepEqual(unzlibSync(compressBloodICC(e,icc)),icc);
 assert.throws(()=>compressBloodICC(e,new Uint8Array(2)),/Некорректный/);
 assert.throws(()=>encodeBloodPNG(e,new Uint8Array(4),2,2),/Некорректный/);
});
test('new production codec preserves all reference pixels, exact ICC and DPI across representative JPEGs',async()=>{
 const names=['tagged.jpg',...(await fs.readdir(new URL('./fixtures/blood-pilot',import.meta.url))).map(n=>'blood-pilot/'+n)];
 for(const name of names){
  const b=await get('./fixtures/'+name),m=checkPilotJPEG(b),r=await pilotPNG(b,policy,opts,async kind=>{assert.equal(kind,'raster');return e});
  assert.equal(r.metadata.engine,'blood-raster');
  const im=convertMagick(b,'JPEG','PNG',opts,policy),p=parsePNG(r.bytes),ref=parsePNG(im.bytes);
  eqPixels(r.bytes,im.bytes);eqPixels(r.bytes,bloodPNG(old,b).bytes);
  assert.deepEqual(pngICC(p),pngICC(ref));assert.deepEqual(r.metadata.outputDpi,im.metadata.outputDpi);
  assert.equal(p.color,m.components===1?0:2);assert.equal(p.width,m.w);
 }
});
test('rotated tagged JPEG retains ICC and swapped 300×200 dpi',async()=>{
 const b=await get('./fixtures/tagged.jpg'),ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(6,24);
 const input=Buffer.concat([b.subarray(0,2),Buffer.from([255,225,0,34]),ex,b.subarray(2)]),n=nativeBloodPNG(e,input),im=convertMagick(input,'JPEG','PNG',opts,policy);
 eqPixels(n.bytes,im.bytes);assert.equal(n.width,80);assert.equal(n.height,140);assert.equal(n.icc.length,588);assert.ok(Math.abs(n.dpi.x-200)<.06&&Math.abs(n.dpi.y-300)<.06);
});
test('tight memory falls back to proven previous Blood decoder with fflate',async()=>{
 const b=await get('../blood-lab/jpeg/sample.jpg'),min=25*1600*1200+b.length+32*1048576+100;
 const r=await pilotPNG(b,{...policy,budget:min},opts,async kind=>{assert.equal(kind,'jpeg');return old});
 assert.equal(r.metadata.engine,'blood-jpeg');
});
function worker(mode,events){return {postMessage(){events.push('post');if(mode==='timeout')return;queueMicrotask(()=>this.onmessage?.({data:mode==='fail'?{fallback:true}:{result:{metadata:{engine:'blood-raster'}}}}))},terminate(){events.push('terminate')}};}
test('batch reuses one worker for two successes, then releases it',async()=>{
 let events=[],count=0,batch=createBloodBatch(()=>{count++;return worker('ok',events)},100);
 for(let i=0;i<2;i++)assert.equal((await batch.convert({size:1},'JPEG','PNG',opts,policy)).metadata.engine,'blood-raster');
 assert.equal(count,1);batch.close();assert.deepEqual(events,['post','post','terminate']);
});
test('failed or timed-out worker is discarded and cancellation does not fallback',async()=>{
 let events=[],count=0,batch=createBloodBatch(()=>worker(++count===1?'fail':'ok',events),100);
 assert.equal(await batch.convert({size:1},'JPEG','PNG',opts,policy),null);
 assert.equal((await batch.convert({size:1},'JPEG','PNG',opts,policy)).metadata.engine,'blood-raster');batch.close();assert.equal(count,2);assert.deepEqual(events,['post','terminate','post','terminate']);
 events=[];batch=createBloodBatch(()=>worker('timeout',events),10);assert.equal(await batch.convert({size:1},'JPEG','PNG',opts,policy),null);batch.close();assert.deepEqual(events,['post','terminate']);
 events=[];batch=createBloodBatch(()=>worker('timeout',events),100);let c=new AbortController(),pending=batch.convert({size:1},'JPEG','PNG',opts,policy,c.signal);c.abort();await assert.rejects(pending,{name:'AbortError'});batch.close();assert.deepEqual(events,['post','terminate']);
});
