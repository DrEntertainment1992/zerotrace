import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodWebPEncode,eligibleWebPEncode,checkWebPEncode,nativeWebPEncode,verifyWebP,pilotWebPEncode} from '../blood-lab/webpencode/core.mjs';
import {checkWebP} from '../blood-lab/still/core.mjs';
import {fixtures as still} from './still-fixtures.mjs';
import {chunk} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {convertMagick} from '../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/webpencode/webpencode.wasm'),e=await makeBloodWebPEncode(binary),init=async name=>{assert.equal(name,'webpencode');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:1,remaining:100*1048576};
const input=b=>Uint8Array.from(Buffer.from(b,'base64'));
function png(w,h,color,{icc=[2,6].includes(color),dpi=false,srgb=false,noise=false,depth=8}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=depth;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*(depth/8),rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 let seed=12345678;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  const i=y*stride+1+(x*ch+k)*(depth/8),val=noise?seed&255:((x*3+y*7+k*32)&255);
  if(depth===8)rows[i]=val;else d.setUint16(i,val*257);
 }
 const parts=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head)];if(icc)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(srgb)parts.push(chunk('sRGB',Uint8Array.of(0)));if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,11811);dd.setUint32(4,7874);den[8]=1;parts.push(chunk('pHYs',den));}
 return Buffer.concat([...parts,chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array())]);
}
function orientation(b,o){const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt16LE(1,20);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(o,24);return Buffer.concat([b.subarray(0,2),Buffer.from([255,225,0,34]),ex,b.subarray(2)]);}
test('native imports nothing and rejects altered WASM',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.raster_to_webp,'function');assert.equal(typeof e.decode_webp,'function');const bad=Uint8Array.from(binary);bad[0]^=1;await assert.rejects(makeBloodWebPEncode(bad),/контрольная сумма/);});
for(const color of [0,2,4,6])for(const noise of [false,true])test('PNG layout '+color+' lossless exact RGBA '+(noise?'noise':'smooth'),async()=>{
 const b=png(127,93,color,{noise}),copy=Buffer.from(b),m=checkWebPEncode(b,'PNG',policy,opts),r=nativeWebPEncode(e,b,m),v=checkWebP(r.bytes);
 assert.deepEqual(v.icc,m.icc);assert.equal(verifyWebP(e,r.bytes,m,r.rgba),127*93*4);assert.deepEqual(copy,b);
 const result=await pilotWebPEncode(b,'PNG',policy,opts,init);assert.equal(result.metadata.engine,'blood-webp-lossless');assert.equal(result.metadata.quality,100);assert.deepEqual(result.bytes,r.bytes);
});
for(const name of ['gif-opaque','gif-alpha'])test('GIF static '+name+' palette and alpha verified',async()=>{const b=input(still[name]),m=checkWebPEncode(b,'GIF',policy,opts),r=nativeWebPEncode(e,b,m);assert.equal(verifyWebP(e,r.bytes,m,r.rgba),m.width*m.height*4);});
const tagged=Buffer.from(await get('./fixtures/tagged.jpg'));
// JFIF unitless, preserving the original ICC and all JPEG samples.
tagged[13]=0;tagged.writeUInt16BE(1,14);tagged.writeUInt16BE(1,16);
for(let o=1;o<=8;o++)test('JPEG unitless orientation '+o+' exact VP8L samples and ICC',async()=>{
 const b=orientation(tagged,o),m=checkWebPEncode(b,'JPEG',policy,opts),r=await pilotWebPEncode(b,'JPEG',policy,opts,init);assert.equal(r.width,o>=5?m.height:m.width);assert.equal(r.height,o>=5?m.width:m.height);assert.deepEqual(checkWebP(r.bytes).icc,m.icc);
});
test('existing ImageMagick 100% is VP8L, 90% is VP8; native output independently decodes exact opaque raster',async()=>{
 await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
 const b=png(127,93,2,{icc:false}),a=convertMagick(b,'PNG','WebP',{...opts,quality:.9},policy),z=convertMagick(b,'PNG','WebP',opts,policy);
 assert.equal(String.fromCharCode(...a.bytes.subarray(12,16)),'VP8 ');assert.equal(String.fromCharCode(...z.bytes.subarray(12,16)),'VP8L');
 const r=await pilotWebPEncode(b,'PNG',policy,opts,init),rgba=(bytes,format)=>ImageMagick.read(bytes,new MagickReadSettings({format}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
 assert.deepEqual(rgba(r.bytes,'WEBP'),rgba(b,'PNG'));assert.deepEqual(rgba(r.bytes,'WEBP'),rgba(z.bytes,'WEBP'));
});
test('DPI, 16-bit, animation, quality and resource gates remain strict',async()=>{
 for(const type of ['PNG','GIF','JPEG']){assert(eligibleWebPEncode({size:100},type,'WebP',opts,policy));assert(canTryBlood({size:100},type,'WebP',opts,policy));assert(!canTryBlood({size:100},type,'WebP',{quality:.9},policy));assert(!canTryBlood({size:100},type,'WebP',{quality:1,resize:100},policy));}
 assert.throws(()=>checkWebPEncode(png(32,32,2,{dpi:true}),'PNG',policy,opts),/DPI/);
 assert.throws(()=>checkWebPEncode(png(32,32,2,{depth:16}),'PNG',policy,opts));
 assert.throws(()=>checkWebPEncode(input(still['gif-animation']),'GIF',policy,opts));
 assert.throws(()=>checkWebPEncode(png(32,32,2),'PNG',{...policy,budget:1},opts),/памяти/);
 const b=png(32,32,2);await assert.rejects(pilotWebPEncode(b,'PNG',policy,{...opts,remaining:1},init),/памяти|лимит/);
 const m=checkWebPEncode(b,'PNG',policy,opts),r=nativeWebPEncode(e,b,m);r.rgba[0]^=1;assert.throws(()=>verifyWebP(e,r.bytes,m,r.rgba),/пиксель/);
});

import {bmpFixture,tiffFixture} from './raster8-fixtures.mjs';
import {verifySourceRGBA} from '../blood-lab/webpencode/core.mjs';
for(const bits of [1,4,8,24])for(const top of [true,false])test('BMP '+bits+' bpp '+(top?'top':'bottom')+' exact VP8L without DPI',async()=>{
 const b=bmpFixture(127,93,{bits,top,dpi:false}),copy=b.slice(),m=checkWebPEncode(b,'BMP',policy,opts),r=nativeWebPEncode(e,b,m);
 assert.equal(verifyWebP(e,r.bytes,m,r.rgba),127*93*4);assert.deepEqual(checkWebP(r.bytes).icc,null);
 assert.deepEqual(b,copy);
 const p=await pilotWebPEncode(b,'BMP',policy,opts,init);assert.equal(p.metadata.engine,'blood-webp-lossless');assert.deepEqual(p.bytes,r.bytes);
});
for(const ch of [1,2,3,4])for(const le of [true,false])test('TIFF8 '+ch+' channels '+(le?'LE predictor2 Deflate':'BE raw')+' exact VP8L and ICC',async()=>{
 const b=tiffFixture(127,93,{ch,le,predictor:le?2:1,comp:le?8:1,dpi:false}),copy=b.slice(),m=checkWebPEncode(b,'TIFF',policy,opts),r=nativeWebPEncode(e,b,m);
 assert.equal(verifyWebP(e,r.bytes,m,r.rgba),127*93*4);assert.deepEqual(checkWebP(r.bytes).icc,m.icc);assert.deepEqual(copy,b);
 const p=await pilotWebPEncode(b,'TIFF',policy,opts,init);assert.equal(p.metadata.engine,'blood-webp-lossless');assert.deepEqual(p.bytes,r.bytes);
});
test('BMP and TIFF guardrails: DPI, alpha association, orientation, multi-page, limits, and unchanged lossy modes',()=>{
 for(const type of ['BMP','TIFF']){
  assert(eligibleWebPEncode({size:12*1048576},type,'WebP',opts,policy));assert(canTryBlood({size:12*1048576},type,'WebP',opts,policy));
  assert(!canTryBlood({size:24*1048576+1},type,'WebP',opts,policy));assert(!canTryBlood({size:100},type,'WebP',{quality:.9},policy));
  assert(!eligibleWebPEncode({size:100},type,'WebP',{...opts,resize:100},policy));
 }
 assert.throws(()=>checkWebPEncode(bmpFixture(32,32),'BMP',policy,opts),/DPI/);
 assert.throws(()=>checkWebPEncode(tiffFixture(32,32),'TIFF',policy,opts),/DPI/);
 assert.throws(()=>checkWebPEncode(tiffFixture(32,32,{unit:1}),'TIFF',policy,opts),/соотношение/);
 assert.throws(()=>checkWebPEncode(tiffFixture(32,32,{ch:4,alpha:1,dpi:false}),'TIFF',policy,opts),/альфа/);
 assert.throws(()=>checkWebPEncode(tiffFixture(32,32,{dpi:false,orientation:6}),'TIFF',policy,opts));
 assert.throws(()=>checkWebPEncode(tiffFixture(32,32,{dpi:false,page:true}),'TIFF',policy,opts));
 assert.throws(()=>checkWebPEncode(bmpFixture(32,32,{dpi:false}),'BMP',{...policy,budget:1},opts),/памяти/);
 assert.throws(()=>checkWebPEncode(bmpFixture(32,32,{bits:32,dpi:false}),'BMP',policy,opts));
});
test('independent source verification rejects corrupted BMP and straight-alpha TIFF samples',()=>{
 for(const [b,type] of [[bmpFixture(32,32,{dpi:false}), 'BMP'],[tiffFixture(32,32,{ch:4,dpi:false}),'TIFF']]){
  const m=checkWebPEncode(b,type,policy,opts),r=nativeWebPEncode(e,b,m);
  r.rgba[0]^=1;assert.throws(()=>verifySourceRGBA(m,r.rgba),/пиксель|сэмпл/);
 }
});
test('independent ImageMagick decode of native BMP and TIFF VP8L opaque outputs',async()=>{
 const rgba=(b,format)=>ImageMagick.read(b,new MagickReadSettings({format}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
 for(const [b,type] of [[bmpFixture(127,93,{dpi:false}), 'BMP'],[tiffFixture(127,93,{ch:3,dpi:false}),'TIFF']]){
  const r=await pilotWebPEncode(b,type,policy,opts,init);assert.deepEqual(rgba(b,type),rgba(r.bytes,'WEBP'));
 }
});
