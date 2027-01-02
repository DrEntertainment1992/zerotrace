import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodFastTIFF8,pilotFastTIFF8,pilotFastJPEGTIFF} from '../blood-lab/fasttiff8/core.mjs';
import {checkTIFF8Input} from '../blood-lab/tiff8/core.mjs';
import {checkJPEGTIFF} from '../blood-lab/jpegtiff/core.mjs';
import {verifyTIFFSamples} from '../blood-lab/tiff16/core.mjs';
import {checkTIFFInput,strip} from '../blood-lab/png16/core.mjs';
import {chunk,parsePNG,decodeRows} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {makeBloodJPEG,bloodDecode} from '../blood-lab/jpeg/core.mjs';
import {orientXY} from '../blood-lab/jpeg/png-convert.mjs';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {prepareHDRRasterAuto,describeHDRRaster} from '../hdr-convert.mjs';
import {makeBloodHDR} from '../blood-lab/hdr/core.mjs';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/fasttiff8/fasttiff8.wasm'),e=await makeBloodFastTIFF8(binary),decoder=await makeBloodJPEG(await get('../blood-lab/jpeg/jpeg.wasm'));
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const init=async k=>{assert.equal(k,'fasttiff8');return e};
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
function sample(w,h,color,{profile=[2,6].includes(color),dpi=true,depth=8,hdr=false,srgb=false,noise=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=depth;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*(depth/8),rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 let seed=12345678;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  const i=y*stride+1+(x*ch+k)*(depth/8),val=noise?seed&255:((x*3+y*7+k*32)&255);
  if(depth===8)rows[i]=val;else d.setUint16(i,val*257);
 }
 const parts=[sig,chunk('IHDR',head)];if(profile)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(hdr)parts.push(chunk('cICP',Uint8Array.of(12,16,0,1)));if(srgb)parts.push(chunk('sRGB',Uint8Array.of(0)));
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,11811);dd.setUint32(4,7874);den[8]=1;parts.push(chunk('pHYs',den));}
 return Buffer.concat([...parts,chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array())]);
}
function raster(t){const stride=t.width*t.ch+1,rows=new Uint8Array(stride*t.height);for(let i=0;i<t.offsets.length;i++){const a=strip(t,i);for(let y=0;y<Math.min(t.rps,t.height-i*t.rps);y++){
  const base=y*(stride-1),dst=(i*t.rps+y)*stride+1;for(let x=0;x<stride-1;x++){let v=a[base+x];if(t.predictor===2&&x>=t.ch)v=(v+rows[dst+x-t.ch])&255;rows[dst+x]=v;}
 }}return {raw:rows,stride}}
function orientation(b,o){const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(o,24);return Buffer.concat([b.subarray(0,2),Buffer.from([255,225,0,34]),ex,b.subarray(2)]);}
test('combined pinned native module exports both codecs; tamper rejected',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.png8_to_tiff,'function');assert.equal(typeof e.jpeg_to_tiff,'function');const bad=Uint8Array.from(binary);bad[0]^=1;await assert.rejects(makeBloodFastTIFF8(bad),/контрольная сумма/);});
for(const color of [0,2,4,6])test('PNG8 '+color+' to TIFF retains every sample including alpha and DPI',async()=>{
 const b=sample(641,129,color),copy=Buffer.from(b),m=checkTIFF8Input(b,policy),r=await pilotFastTIFF8(b,policy,opts,init),rows=decodeRows(m.p),t=checkTIFFInput(r.bytes,policy,{},8),v=verifyTIFFSamples(r.bytes,m,8,rows);
 assert.equal(v.predictor,2);assert.equal(v.samples,641*129*m.ch);assert.deepEqual(raster(t).raw,rows.raw);assert.deepEqual(v.icc,m.icc);assert.equal(v.dpi.x,m.dpi.x);assert.deepEqual(b,copy);
});
test('adaptive raw PNG preserves entropy and no metadata is invented',async()=>{
 const b=sample(256,256,2,{profile:false,dpi:false,noise:true}),m=checkTIFF8Input(b,policy),r=await pilotFastTIFF8(b,policy,opts,init),v=verifyTIFFSamples(r.bytes,m,8,decodeRows(m.p));assert.equal(v.compression,1);assert.equal(v.dpi,null);assert.equal(v.icc,null);
});
test('explicit sRGB assigned, HDR requires consent, PNG16 route remains distinct',async()=>{
 const b=sample(64,48,2,{profile:false,dpi:false,srgb:true}),r=await pilotFastTIFF8(b,policy,opts,init);assert.equal(r.metadata.iccAssigned,true);assert.equal(r.metadata.outputDpi,null);
 const high=sample(64,48,2,{profile:false,hdr:true,depth:16});
 await assert.rejects(pilotFastTIFF8(high,policy,opts,init));
 const hdr=await makeBloodHDR(await get('../blood-lab/hdr/hdr.wasm'));await assert.rejects(prepareHDRRasterAuto(high,'TIFF',{allowLoss:false,policy,options:opts,init:async()=>hdr}),/Подтвердите/);
 const p=await prepareHDRRasterAuto(high,'TIFF',{allowLoss:true,policy,options:opts,init:async()=>hdr}),result=describeHDRRaster(await pilotFastTIFF8(p.bytes,policy,opts,init),p);assert.equal(result.metadata.sourceDepth,16);assert.equal(result.metadata.outputDepth,8);assert.equal(result.metadata.iccPreserved,false);
});
async function jpegExact(b){
 const m=checkJPEGTIFF(b,policy,opts),r=await pilotFastJPEGTIFF(b,policy,opts,init),{p,ch,jpeg}=m,t=checkTIFFInput(r.bytes,policy,{},8),rows=raster(t),{pixels}=bloodDecode(decoder,b,jpeg);
 assert.equal(t.ch,ch);assert.equal(r.width,p.width);assert.equal(r.height,p.height);assert.deepEqual(t.icc,m.icc);
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){const [sx,sy]=orientXY(x,y,jpeg.width,jpeg.height,jpeg.orientation);for(let k=0;k<ch;k++)assert.equal(rows.raw[y*rows.stride+1+x*ch+k],pixels[(sy*jpeg.width+sx)*4+k]);}
 assert.equal(verifyTIFFSamples(r.bytes,m,8,rows).samples,p.width*p.height*ch);return r;
}
const tagged=await get('./fixtures/tagged.jpg');
for(let o=1;o<=8;o++)test('fast JPEG EXIF orientation '+o+' exact DPI/ICC',async()=>{
 const b=orientation(tagged,o),copy=Buffer.from(b),r=await jpegExact(b);assert.deepEqual(r.metadata.outputDpi,o>=5?{x:200,y:300}:{x:300,y:200});assert.deepEqual(b,copy);
});
test('fast JPEG baseline, progressive, grayscale and chroma sampling',async()=>{for(const n of await fs.readdir(new URL('./fixtures/blood-pilot',import.meta.url)))await jpegExact(await get('./fixtures/blood-pilot/'+n));});
test('memory and result caps, corrupted source and predictor reference are rejected',async()=>{
 const b=sample(641,129,6),m=checkTIFF8Input(b,policy),r=await pilotFastTIFF8(b,policy,opts,init),rows=decodeRows(m.p);
 rows.raw[rows.stride+1]^=1;assert.throws(()=>verifyTIFFSamples(r.bytes,m,8,rows),/сэмпл/);
 await assert.rejects(pilotFastTIFF8(b,policy,{...opts,remaining:1},init),/памяти|лимит/);
 await assert.rejects(pilotFastJPEGTIFF(tagged,{...policy,budget:1},opts,init),/памяти/);
 await assert.rejects(pilotFastJPEGTIFF(Buffer.concat([tagged,Buffer.from([0])]),policy,opts,init),/полного/);
});
