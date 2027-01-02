import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodPNGJPEG,checkPNG8,pilotPNGJPEG,jpegPSNR,eligiblePNGJPEG} from '../blood-lab/pngjpeg/core.mjs';
import {parsePNG,chunk,codedSample,pngICC} from '../png-depth.mjs';
import {prepareHDRRaster} from '../hdr-convert.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {jpegMetadata} from '../blood-lab/jpeg/png-convert.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {convertMagick} from '../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
import {canTryBlood,createBloodBatch} from '../blood-jpeg-client.mjs';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/pngjpeg/pngjpeg.wasm'),e=await makeBloodPNGJPEG(binary),init=async kind=>{assert.equal(kind,'pngjpeg');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,allowHDRRaster:true,remaining:100*1048576};
await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
const read=b=>ImageMagick.read(b,new MagickReadSettings({format:'JPEG'}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
const SIG=Buffer.from([137,80,78,71,13,10,26,10]);
function sample(w,h,{depth=8,alpha=false,hdr=false,noise=false,gray=false,dpi=[300,200]}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=depth;head[9]=gray?alpha?4:0:alpha?6:2;
 const ch=gray?(alpha?2:1):(alpha?4:3),stride=1+w*ch*depth/8,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);let seed=123456;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*stride+1+x*ch*depth/8;
  for(let k=0;k<ch;k++){
   let c=alpha&&k===ch-1?(x===0?0:Math.min(255,x*4)):noise?rand():[x%256,y%256,(x+y)%256][k];
   if(depth===16)d.setUint16(i+2*k,hdr&&!(alpha&&k===ch-1)?Math.round(codedSample(c/255*.15,16)*65535):c*257);
   else rows[i+k]=c;
  }
 }
 const parts=[SIG,chunk('IHDR',head)];
 if(!gray)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(hdr)parts.push(chunk('cICP',Uint8Array.of(12,16,0,1)));
 if(dpi){let b=new Uint8Array(9),dd=new DataView(b.buffer);dd.setUint32(0,Math.round(dpi[0]/.0254));dd.setUint32(4,Math.round(dpi[1]/.0254));b[8]=1;parts.push(chunk('pHYs',b));}
 parts.push(chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array()));
 return Buffer.concat(parts);
}
test('pinned new module has no imports and earlier module stays independent',async()=>{
 const m=await WebAssembly.compile(binary);assert.equal(WebAssembly.Module.imports(m).length,0);
 for(const k of ['decode_jpeg','decode_png','png_to_jpeg'])assert.equal(typeof e[k],'function');
 const b=binary.slice();b[0]^=1;await assert.rejects(makeBloodPNGJPEG(b),/контрольная сумма/);
});
test('native default JPEG preserves dimensions, exact wide-gamut and sRGB ICC, and asymmetric DPI',async()=>{
 for(const n of ['tagged.png','wide.png','untagged.png']){
  const b=await get('./fixtures/'+n),r=await pilotPNGJPEG(b,policy,opts,init),ref=convertMagick(b,'PNG','JPEG',opts,policy),j=jpegMetadata(r.bytes),im=jpegMetadata(ref.bytes);
  assert.equal(r.metadata.engine,'blood-png-jpeg');assert.equal(j.width,im.width);assert.equal(j.height,im.height);assert.deepEqual(j.icc,im.icc);assert.deepEqual(j.dpi,im.dpi);
  let p=parsePNG(b),a=jpegPSNR(p,read(r.bytes)).psnr,c=jpegPSNR(p,read(ref.bytes)).psnr;assert(a>=30);assert(a>=c-1.0,n+' '+a+' '+c);
 }
});
test('RGBA flattens against white, gray becomes RGB with no invented profile',async()=>{
 for(const gray of [false,true]){const b=sample(85,71,{alpha:true,gray}),r=await pilotPNGJPEG(b,policy,opts,init),j=jpegMetadata(r.bytes),px=read(r.bytes);assert.equal(px[3],255);assert(px[0]>245&&px[1]>245&&px[2]>245);assert.equal(!!j.icc,!gray);assert(jpegPSNR(parsePNG(b),px).psnr>35);}
});
test('16-bit HDR needs explicit permission, actual SDR profile and DPI, original remains byte-identical',async()=>{
 const b=sample(128,96,{depth:16,hdr:true,alpha:true,dpi:[96,96]}),original=Buffer.from(b);
 await assert.rejects(pilotPNGJPEG(b,policy,{...opts,allowHDRRaster:false},init),/подтверждение/);
 const n=await pilotPNGJPEG(b,policy,opts,init),prepared=prepareHDRRaster(b,'JPEG',{allowLoss:true,mobile:true}),im=convertMagick(prepared.bytes,'PNG','JPEG',{quality:.9,jpeg16RGB:true},policy),j=jpegMetadata(n.bytes);
 assert.equal(n.metadata.sourceDepth,16);assert.equal(n.metadata.hdrColorMode,'converted');assert.deepEqual(n.metadata.outputDpi,{x:96,y:96});assert.deepEqual(j.icc,standardSRGB());assert.deepEqual(b,original);
 assert(jpegPSNR(parsePNG(prepared.bytes),read(n.bytes)).psnr>=jpegPSNR(parsePNG(prepared.bytes),read(im.bytes)).psnr-1);
});
test('unsupported cICP, APNG, unknown metadata, conflicting ICC or noninteger ordinary DPI never silently bypass',async()=>{
 const b=sample(16,16),p=parsePNG(b),add=c=>Buffer.concat([SIG,p.list[0].raw,c,...p.list.slice(1).map(x=>x.raw)]);
 for(const tag of ['cICP','acTL','tRNS','zzZZ'])assert.throws(()=>checkPNG8(add(chunk(tag,new Uint8Array(4)))),/непроверенный/);
 assert.throws(()=>checkPNG8(Buffer.concat([b,Buffer.of(1)])),/структура/);
 assert.throws(()=>checkPNG8(sample(16,16,{dpi:[100.3,203.2]})),/DPI/);
 const bad=await get('./fixtures/nonstandard-gamma.png');assert.throws(()=>checkPNG8(bad),/гамма/);
});
test('quality or output limits and insufficient budget reject native and keep the ordinary route eligible',async()=>{
 const b=sample(127,93,{noise:true});await assert.rejects(pilotPNGJPEG(b,policy,opts,init),/качества/);
 const ordinary=sample(32,32);await assert.rejects(pilotPNGJPEG(ordinary,{...policy,budget:25*1048576},opts,init),/памяти/);
 await assert.rejects(pilotPNGJPEG(ordinary,policy,{...opts,remaining:1},init),/лимит результата/);
});
test('pilot is default-quality original-size only; PNG->JPEG participates in same batch with fresh worker when routes change',async()=>{
 const f={size:123};
 for(const fn of [eligiblePNGJPEG,canTryBlood]){
  assert(fn(f,'PNG','JPEG',opts,policy));assert(!fn(f,'PNG','JPEG',{...opts,quality:1},policy));assert(!fn(f,'PNG','JPEG',{...opts,resize:2048},policy));assert(!fn(f,'PNG','JPEG',{...opts,disableBlood:true},policy));
 }
 let starts=0,stops=0,types=[],batch=createBloodBatch(()=>{starts++;return {postMessage({type,target}){types.push(type+'→'+target);queueMicrotask(()=>this.onmessage?.({data:{result:{bytes:new Uint8Array([1])}}}))},terminate(){stops++}}},100);
 for(const [type,target] of [['PNG','JPEG'],['PNG','JPEG'],['JPEG','PNG']])assert(await batch.convert(f,type,target,opts,policy));
 batch.close();assert.equal(starts,2);assert.equal(stops,2);assert.deepEqual(types,['PNG→JPEG','PNG→JPEG','JPEG→PNG']);
});
