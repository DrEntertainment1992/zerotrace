import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fixtures as still,references} from './still-fixtures.mjs';
import {fixtures as vp8} from './vp8-fixtures.mjs';
import {bmpFixture} from './raster8-fixtures.mjs';
import {unzlibSync} from '../vendor/fflate/fflate.mjs';
import {makeBloodRasterTIFF,eligibleRasterTIFF,checkRasterTIFF,nativeRasterTIFF,pilotRasterTIFF} from '../blood-lab/rastertiff/core.mjs';
import {verifyTIFFSamples} from '../blood-lab/tiff16/core.mjs';
import {jpegMetadata} from '../blood-lab/jpeg/png-convert.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/rastertiff/rastertiff.wasm',import.meta.url)),e=await makeBloodRasterTIFF(binary),init=async name=>{assert.equal(name,'rastertiff');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const input=b=>Uint8Array.from(Buffer.from(b,'base64'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const expectedICC=jpegMetadata(await fs.readFile(new URL('./fixtures/tagged.jpg',import.meta.url))).icc;
function rgba(m,source){const out=new Uint8Array(m.width*m.height*4);for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){const i=y*source.stride+1+x*m.ch,j=(y*m.width+x)*4;out[j]=source.raw[i];out[j+1]=source.raw[i+1];out[j+2]=source.raw[i+2];out[j+3]=m.ch===4?source.raw[i+3]:255;}return out;}
test('native WASM no imports and rejects altered binary',async()=>{
 assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);
 assert.equal(typeof e.raster_to_tiff,'function');let bad=Uint8Array.from(binary);bad[0]^=1;await assert.rejects(makeBloodRasterTIFF(bad),/контрольная сумма/);
});
async function compare(b,type,ref,icc){
 const copy=b.slice(),m=checkRasterTIFF(b,type,policy,opts),r=nativeRasterTIFF(e,b,m),v=verifyTIFFSamples(r.bytes,m,8,r.source);
 assert.equal(sha(rgba(m,r.source)),ref);assert.deepEqual(v.icc,icc);assert.equal(v.dpi,null);assert.equal(v.samples,m.width*m.height*m.ch);assert.deepEqual(b,copy);
 const result=await pilotRasterTIFF(b,type,policy,opts,init);assert.equal(result.metadata.engine,'blood-raster-tiff');assert.deepEqual(result.bytes,r.bytes);
}
for(const [name,ref] of Object.entries(references))test('direct TIFF exact independent Pillow reference '+name,async()=>{
 const b=input(still[name]),type=name.startsWith('gif')?'GIF':'WebP',m=checkRasterTIFF(b,type,policy);
 await compare(b,type,sha(unzlibSync(Buffer.from(ref,'base64'))),m.icc);
});
for(const f of vp8)test('direct TIFF exact independent libwebp reference '+f.name,async()=>{
 await compare(input(f.input),'WebP',f.rgbaSHA256,f.icc?expectedICC:null);
});
for(const bits of [1,4,8,24])for(const top of [true,false])test('BMP direct TIFF '+bits+' bpp '+(top?'top':'bottom')+' exact samples/DPI',async()=>{
 const b=bmpFixture(127,93,{bits,top}),m=checkRasterTIFF(b,'BMP',policy,opts),r=nativeRasterTIFF(e,b,m),v=verifyTIFFSamples(r.bytes,m,8,r.source);
 assert.equal(v.samples,127*93*3);assert.ok(Math.abs(v.dpi.x-m.dpi.x)<.0001);assert.ok(Math.abs(v.dpi.y-m.dpi.y)<.0001);assert.equal(v.icc,null);
 const result=await pilotRasterTIFF(b,'BMP',policy,opts,init);assert.deepEqual(result.bytes,r.bytes);
});
test('adaptive Deflate for flat data, raw for incompressible, damaged samples rejected',()=>{
 const b=bmpFixture(256,256,{bits:24,dpi:false}),m=checkRasterTIFF(b,'BMP',policy);b.fill(80,m.off);let r=nativeRasterTIFF(e,b,m);assert.equal(verifyTIFFSamples(r.bytes,m,8,r.source).compression,8);
 let x=0x5d321ff2;for(let i=m.off;i<b.length;i++){x^=x<<13;x^=x>>>17;x^=x<<5;b[i]=x&255}
 r=nativeRasterTIFF(e,b,m);assert.equal(verifyTIFFSamples(r.bytes,m,8,r.source).compression,1);
 r.source.raw[1]^=1;assert.throws(()=>verifyTIFFSamples(r.bytes,m,8,r.source),/сэмпл/);
});
test('strict route eligibility and resource limits; animation rejected',async()=>{
 const b=input(still['gif-opaque']);
 for(const type of ['BMP','GIF','WebP']){
  assert(eligibleRasterTIFF({size:100},type,'TIFF',opts,policy));assert(canTryBlood({size:100},type,'TIFF',opts,policy));
  assert(!canTryBlood({size:100},type,'TIFF',{resize:100},policy));
 }
 for(const [name,type] of [['gif-animation','GIF'],['webp-animation','WebP']]) assert.throws(()=>checkRasterTIFF(input(still[name]),type,policy));
 assert.throws(()=>checkRasterTIFF(b.subarray(0,b.length-1),'GIF',policy));
 assert.throws(()=>checkRasterTIFF(b,'GIF',{...policy,budget:1}),/памяти/);
 assert.throws(()=>checkRasterTIFF(bmpFixture(32,32,{bits:32}),'BMP',policy));
 await assert.rejects(pilotRasterTIFF(b,'GIF',policy,{...opts,remaining:1},init),/памяти|лимит результата/);
});
test('large multi-strip horizontal predictor is reversible and refuses tampering',()=>{
 const b=bmpFixture(641,129,{bits:24,dpi:false}),m=checkRasterTIFF(b,'BMP',policy);
 // Distinct row origins and channel gradients, with modulo-256 wraparound.
 for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
  const i=m.off+y*m.stride+3*x;b[i]=(3*x+y)&255;b[i+1]=(x+7*y)&255;b[i+2]=(x*2+y*11)&255;
 }
 const r=nativeRasterTIFF(e,b,m),v=verifyTIFFSamples(r.bytes,m,8,r.source);assert.equal(v.predictor,2);assert.equal(v.compression,8);
 const d=new DataView(r.bytes.buffer,r.bytes.byteOffset,r.bytes.byteLength),off=d.getUint32(4),n=d.getUint16(off);let pred=0,rps=0;
 for(let i=0;i<n;i++){let p=off+2+12*i;if(d.getUint16(p)===317)pred=p;if(d.getUint16(p)===278)rps=d.getUint32(p+8)}
 assert.ok(pred&&rps>1&&rps<m.height);
 const corrupt=r.bytes.slice();new DataView(corrupt.buffer).setUint16(pred+8,1);assert.throws(()=>verifyTIFFSamples(corrupt,m,8,r.source),/predictor/);
 for(const i of [1,3, m.width*m.ch, r.source.stride+1, r.source.stride*rps+1]){
  const original=r.source.raw[i];r.source.raw[i]^=1;assert.throws(()=>verifyTIFFSamples(r.bytes,m,8,r.source),/сэмпл/);r.source.raw[i]=original;
 }
 assert.equal(verifyTIFFSamples(r.bytes,m,8,r.source).samples,m.width*m.height*3);
});
test('optimized predictor TIFF converts through existing Blood TIFF → PNG codec byte-exact',async()=>{
 const b=bmpFixture(641,129,{bits:24}),m=checkRasterTIFF(b,'BMP',policy);
 for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){
  const i=m.off+y*m.stride+3*x;b[i]=(3*x+y)&255;b[i+1]=(x+7*y)&255;b[i+2]=(x*2+y*11)&255;
 }
 const r=nativeRasterTIFF(e,b,m);assert.equal(verifyTIFFSamples(r.bytes,m,8,r.source).predictor,2);
 const {makeBloodPNG8,pilotPNG8}=await import('../blood-lab/png8/core.mjs');
 const {parsePNG,decodeRows}=await import('../png-depth.mjs');
 const codec=await makeBloodPNG8(await fs.readFile(new URL('../blood-lab/png8/png8.wasm',import.meta.url)));
 const p=await pilotPNG8(r.bytes,'TIFF',policy,opts,async()=>codec),png=parsePNG(p.bytes),rows=decodeRows(png);
 assert.deepEqual(rows.raw,r.source.raw);assert.deepEqual(p.metadata.sourceDpi,p.metadata.outputDpi);
});
