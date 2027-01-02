import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {checkPilotJPEG,eligiblePilot,pilotPNG} from '../blood-jpeg-pilot.mjs';
import {canTryBlood,tryBloodFile} from '../blood-jpeg-client.mjs';
import {makeBloodJPEG,diff} from '../blood-lab/jpeg/core.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
import {convertMagick} from '../magick-core.js';
import {parsePNG,pngICC,dpiOf} from '../png-depth.mjs';
const binary=await fs.readFile(new URL('../blood-lab/jpeg/jpeg.wasm',import.meta.url));
const e=await makeBloodJPEG(binary);
const file=async name=>fs.readFile(new URL('./fixtures/'+name,import.meta.url));
await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>fs.readFile(new URL('../vendor/magick/magick.wasm.part'+p,import.meta.url))))));
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576};
const standard=await file('tagged.jpg');
const init=async()=>e;
const opts={quality:.9,resize:0,remaining:100*1048576};
const readRGBA=b=>ImageMagick.read(b,new MagickReadSettings({format:'PNG'}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
const addMarker=(b,k,buf)=>Buffer.concat([b.subarray(0,2),Buffer.from([255,k,(buf.length+2)>>8,(buf.length+2)&255]),buf,b.subarray(2)]);
test('pilot proves identical decoded PNG pixels and original ICC/DPI on RGB with subsampling/progressive and grayscale',async()=>{
 const names=await fs.readdir(new URL('./fixtures/blood-pilot/',import.meta.url));
 assert.equal(names.length,6);
 for(const n of names){
  const b=await file('blood-pilot/'+n),out=await pilotPNG(b,policy,opts,init),ref=convertMagick(b,'JPEG','PNG',opts,policy);
  assert.equal(out.metadata.engine,'blood-jpeg');assert.equal(out.width,ref.width);assert.equal(out.height,ref.height);
  assert.deepEqual(diff(readRGBA(out.bytes),readRGBA(ref.bytes)),{exact:100,over2:0,mean:0,max:0,alpha:0},n);
  assert.deepEqual(out.metadata.sourceDpi,ref.metadata.sourceDpi);assert.deepEqual(out.metadata.outputDpi,ref.metadata.outputDpi);
  assert.deepEqual(pngICC(parsePNG(out.bytes)),pngICC(parsePNG(ref.bytes)),n);assert.equal(out.metadata.iccPresent,ref.metadata.iccPresent);
 }
});
test('pilot strips private EXIF and preserves all rotated pixel samples and swapped DPI axes',async()=>{
 const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(6,24);
 const b=addMarker(standard,225,ex),out=await pilotPNG(b,policy,opts,init),ref=convertMagick(b,'JPEG','PNG',opts,policy);
 assert.equal(out.width,80);assert.equal(out.height,140);assert.deepEqual(out.metadata.sourceDpi,{x:200,y:300});assert.equal(out.metadata.profileBytes,588);
 assert.deepEqual(diff(readRGBA(out.bytes),readRGBA(ref.bytes)),{exact:100,over2:0,mean:0,max:0,alpha:0});
 assert(!parsePNG(out.bytes).list.some(x=>['eXIf','tEXt','zTXt','iTXt'].includes(x.type)));assert.deepEqual(pngICC(parsePNG(out.bytes)),pngICC(parsePNG(ref.bytes)));
});
test('literal ICC and DPI absent remain absent; max output and conservative memory budget checked',async()=>{
 const b=await fs.readFile(new URL('../blood-lab/jpeg/sample.jpg',import.meta.url)),r=await pilotPNG(b,policy,opts,init);
 assert.equal(r.metadata.iccPresent,false);assert.equal(r.metadata.sourceDpi,null);assert.equal(dpiOf(parsePNG(r.bytes)),null);
 await assert.rejects(pilotPNG(standard,policy,{...opts,remaining:1},init),/лимит результата/);
 await assert.rejects(pilotPNG(b,{...policy,budget:30*1048576},opts,init),/лимит|памяти/);
});
test('unknown APP markers, concatenated JPEG, trailing data, incomplete scan and nonstandard colour sampling never use pilot',()=>{
 for(const [m,b] of [[225,Buffer.from('http://ns.adobe.com/xap/1.0/\0')],[226,Buffer.from('MPF\0gain-map')],[238,Buffer.from('Adobe\0\0\0\0\0\0\0')],[237,Buffer.from('Photoshop')]])assert.throws(()=>checkPilotJPEG(addMarker(standard,m,b)),/Blood pilot/);
 assert.throws(()=>checkPilotJPEG(Buffer.concat([standard,standard])),/полного/);
 assert.throws(()=>checkPilotJPEG(standard.subarray(0,standard.length-2)),/EOI|полного|маркер/);
 const weird=Buffer.from(standard),sof=weird.indexOf(Buffer.from([255,192]));weird[sof+10]=82;assert.throws(()=>checkPilotJPEG(weird),/цветовая разметка/);
});
test('missing/conflicting invalid ICC or EXIF metadata fall back rather than silently changing colour',()=>{
 const damaged=Buffer.from(standard),pos=damaged.indexOf(Buffer.from('ICC_PROFILE\0'))+14;damaged[pos+36]=0;assert.throws(()=>checkPilotJPEG(damaged),/ICC/);
 const badtag=Buffer.from(standard);badtag.writeUInt32BE(0x7fffffff,pos+136);assert.throws(()=>checkPilotJPEG(badtag),/ICC/);
 const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(9,24);assert.throws(()=>checkPilotJPEG(addMarker(standard,225,ex)),/ориентация/);
});
test('pilot tightly gates the ordinary converter; resize, nondefault quality, other format and large files stay original',()=>{
 const f={size:standard.length};
 for(const fn of [canTryBlood,eligiblePilot]){
  assert(fn(f,'JPEG','PNG',opts,policy));
  assert(!fn(f,'JPEG','PNG',{...opts,disableBlood:true},policy));assert(!fn(f,'JPEG','TIFF',opts,policy));assert(!fn(f,'JPEG','PNG',{...opts,resize:2048},policy));
  assert(!fn(f,'JPEG','PNG',{...opts,quality:1},policy));assert(!fn({size:9*1048576},'JPEG','PNG',opts,policy));
 }
});
function stub(kind,events){return {postMessage(){events.push('post');if(kind==='throw')throw Error('load');if(kind==='fallback')queueMicrotask(()=>this.onmessage({data:{fallback:true}}));if(kind==='success')queueMicrotask(()=>this.onmessage({data:{result:{bytes:Uint8Array.of(1),metadata:{engine:'blood-jpeg'}}}}));if(kind==='trap')queueMicrotask(()=>this.onerror({message:'trap'}))},terminate(){events.push('terminated')}};}
test('disposable worker resolves to original codec on unsupported, trap, timeout and load error',async()=>{
 for(const mode of ['fallback','trap','timeout','throw']){const events=[];assert.equal(await tryBloodFile({size:1},'JPEG','PNG',opts,policy,null,()=>{},()=>stub(mode,events),10),null);assert.deepEqual(events,['post','terminated']);}
 const events=[];assert.equal(await tryBloodFile({size:1},'JPEG','TIFF',opts,policy,null,()=>{},()=>stub('success',events),10),null);assert.deepEqual(events,[]);
});
test('successful pilot worker returns output and cancels distinctly without invoking fallback',async()=>{
 const events=[],result=await tryBloodFile({size:1},'JPEG','PNG',opts,policy,null,()=>{},()=>stub('success',events),10);assert.equal(result.metadata.engine,'blood-jpeg');assert.deepEqual(events,['post','terminated']);
 const controller=new AbortController(),a=[];const pending=tryBloodFile({size:1},'JPEG','PNG',opts,policy,controller.signal,()=>{},()=>stub('timeout',a),1000);controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.deepEqual(a,['post','terminated']);
});
