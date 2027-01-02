import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodICO,eligibleICO,checkICOInput,nativeICO,verifyIcon,pilotICO} from '../blood-lab/icoencode/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {chunk} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {bmpFixture,tiffFixture} from './raster8-fixtures.mjs';
import {fixtures as still} from './still-fixtures.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {convertMagick} from '../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/icoencode/icoencode.wasm'),e=await makeBloodICO(binary),init=async name=>{assert.equal(name,'icoencode');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,icon:64,remaining:100*1048576};
function png(w,h,color,{icc=false,dpi=false,depth=8,uniform=false,transparent=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=depth;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*(depth/8),rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  const i=y*stride+1+(x*ch+k)*(depth/8),val=uniform?(k===ch-1&&(ch===2||ch===4)?(transparent?0:128):64+k*31):((x*3+y*7+k*32)&255);
  if(depth===8)rows[i]=val;else d.setUint16(i,val*257);
 }
 const parts=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head)];if(icc)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,11811);dd.setUint32(4,7874);den[8]=1;parts.push(chunk('pHYs',den));}
 return Buffer.concat([...parts,chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array())]);
}
const orientation=(b,o)=>{const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(o,24);return Buffer.concat([b.subarray(0,2),Buffer.from([255,225,0,34]),ex,b.subarray(2)]);};
test('real native module, no imports, corrupted binary rejected',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodICO(b),/контрольная сумма/);});
for(const size of [32,64,128,256])for(const color of [0,2,4,6])test('PNG layout '+color+' to ICO '+size+' exact embedded PNG and geometry',async()=>{
 const b=png(137,89,color),m=checkICOInput(b,'PNG',policy,{...opts,icon:size}),r=nativeICO(e,b,m,true);
 assert.equal(m.rw,size);assert.equal(m.rh,Math.round(89*size/137));assert.equal(verifyIcon(r.bytes,m,r.square,r.source),4*size*size);
 const p=await pilotICO(b,'PNG',policy,{...opts,icon:size},init);assert.equal(p.metadata.engine,'blood-ico');assert.deepEqual(p.bytes,r.bytes);
});
for(const dimensions of [[64,64],[64,29],[17,64]])test('already correctly sized PNG preserves pixels plus centered padding '+dimensions,()=>{
 const b=png(...dimensions,6),m=checkICOInput(b,'PNG',policy,opts),r=nativeICO(e,b,m,true);assert.equal(verifyIcon(r.bytes,m,r.square,r.source),64*64*4);
});
test('constant translucent color preserves its alpha, transparent border and no halo',()=>{
 const b=png(200,100,6,{uniform:true}),m=checkICOInput(b,'PNG',policy,opts),r=nativeICO(e,b,m,true);
 for(let y=m.y;y<m.y+m.rh;y++)for(let x=m.x;x<m.x+m.rw;x++){const i=(y*m.size+x)*4;assert.deepEqual(Array.from(r.square.subarray(i,i+4)),[64,95,126,128]);}
 const z=png(200,100,6,{uniform:true,transparent:true}),n=checkICOInput(z,'PNG',policy,opts),a=nativeICO(e,z,n,true);assert(a.square.every(v=>v===0));
});
for(const bits of [1,4,8,24])test('BMP '+bits+' bpp to icon',()=>{const b=bmpFixture(101,199,{bits,dpi:false}),m=checkICOInput(b,'BMP',policy,opts),r=nativeICO(e,b,m,true);assert.equal(verifyIcon(r.bytes,m,r.square,r.source),16384);});
for(const ch of [1,2,3,4])test('TIFF8 '+ch+' channels to icon',()=>{const b=tiffFixture(113,81,{ch,profile:false,dpi:false,predictor:2}),m=checkICOInput(b,'TIFF',policy,opts),r=nativeICO(e,b,m,true);assert.equal(verifyIcon(r.bytes,m,r.square,r.source),16384);});
for(const name of ['gif-opaque','gif-alpha'])test('GIF '+name+' to icon',()=>{const b=Buffer.from(still[name],'base64'),m=checkICOInput(b,'GIF',policy,opts),r=nativeICO(e,b,m,true);assert.equal(verifyIcon(r.bytes,m,r.square,r.source),16384);});
test('JPEG with no density/profile preserves decoded pixels, ambiguous EXIF falls back',async()=>{
 await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
 const b=png(64,39,2),j=convertMagick(b,'PNG','JPEG',{quality:.9},policy).bytes;
 const m=checkICOInput(j,'JPEG',policy,opts),r=nativeICO(e,j,m,true);assert.equal(m.orientation,1);assert.equal(verifyIcon(r.bytes,m,r.square,r.source),16384);
 for(let o=1;o<=8;o++)assert.throws(()=>checkICOInput(orientation(j,o),'JPEG',policy,opts),/EXIF/);
});
test('WebP lossless and lossy without ICC accepted and decoded',async()=>{
 const p=png(126,65,6);for(const quality of [.9,1]){
  const b=convertMagick(p,'PNG','WebP',{quality},policy).bytes,m=checkICOInput(b,'WebP',policy,opts),r=nativeICO(e,b,m,true);
  assert.equal(m.kind,quality===1?6:7);assert.equal(verifyIcon(r.bytes,m,r.square,r.source),16384);
 }
});
test('guardrails for profile, DPI, 16-bit, unsupported mode, animation and limits',()=>{
 for(const type of ['PNG','JPEG','GIF','BMP','TIFF','WebP']){
  assert(eligibleICO({size:100},type,'ICO',opts,policy));assert(canTryBlood({size:100},type,'ICO',opts,policy));
  assert(!canTryBlood({size:100},type,'ICO',{...opts,icon:48},policy));assert(!canTryBlood({size:100},type,'ICO',{...opts,resize:100},policy));
 }
 assert.throws(()=>checkICOInput(png(32,32,2,{icc:true}),'PNG',policy,opts),/ICC/);
 assert.throws(()=>checkICOInput(png(32,32,2,{dpi:true}),'PNG',policy,opts),/DPI/);
 assert.throws(()=>checkICOInput(png(32,32,2,{depth:16}),'PNG',policy,opts));
 assert.throws(()=>checkICOInput(tiffFixture(32,32),'TIFF',policy,opts));
 assert.throws(()=>checkICOInput(bmpFixture(32,32),'BMP',policy,opts));
 assert.throws(()=>checkICOInput(Buffer.from(still['gif-animation'],'base64'),'GIF',policy,opts));
 assert.throws(()=>checkICOInput(png(32,32,2),'PNG',{...policy,budget:1},opts),/памяти/);
});
test('ICO container, decoded raster and padding tampering rejected',()=>{
 const b=png(64,29,6),m=checkICOInput(b,'PNG',policy,opts),r=nativeICO(e,b,m,true);
 const v=r.bytes.slice();v[18]=23;assert.throws(()=>verifyIcon(v,m,r.square,r.source),/структура/);
 r.square[0]=255;assert.throws(()=>verifyIcon(r.bytes,m,r.square,r.source),/пиксель/);
});
