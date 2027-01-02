import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodTIFF8,checkTIFF8Input,pilotTIFF8,eligibleTIFF8,nativeTIFF8} from '../blood-lab/tiff8/core.mjs';
import {verifyTIFFSamples} from '../blood-lab/tiff16/core.mjs';
import {checkTIFFInput,strip} from '../blood-lab/png16/core.mjs';
import {chunk,parsePNG,decodeRows} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {prepareHDRRasterAuto,describeHDRRaster} from '../hdr-convert.mjs';
import {makeBloodHDR} from '../blood-lab/hdr/core.mjs';
const binary=await fs.readFile(new URL('../blood-lab/tiff8/tiff8.wasm',import.meta.url)),e=await makeBloodTIFF8(binary),init=async key=>{assert.equal(key,'tiff8');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const SIG=Buffer.from([137,80,78,71,13,10,26,10]);
function sample(w,h,{color=2,profile=true,pq=false,explicitSRGB=false,dpi=[300,200],sub=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=8;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 for(let y=0;y<h;y++){const start=y*stride;for(let x=0;x<w;x++)for(let k=0;k<ch;k++)d.setUint8(start+1+(x*ch+k),(x*331+y*719+k*16395)&255);
 if(sub){rows[start]=1;for(let k=stride-1;k>=1+ch;k--)rows[start+k]=(rows[start+k]-rows[start+k-ch])&255;}}
 const parts=[SIG,chunk('IHDR',head)];
 if(profile)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(pq)parts.push(chunk('cICP',Uint8Array.of(12,16,0,1)));if(explicitSRGB)parts.push(chunk('sRGB',Uint8Array.of(0)));
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,Math.round(dpi[0]/.0254));dd.setUint32(4,Math.round(dpi[1]/.0254));den[8]=1;parts.push(chunk('pHYs',den));}
 parts.push(chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array()));
 return Buffer.concat(parts);
}
test('actual pinned TIFF8 WASM imports nothing and rejects altered binary',async()=>{
 const mod=await WebAssembly.compile(binary);assert.equal(WebAssembly.Module.imports(mod).length,0);assert.equal(typeof e.png8_to_tiff,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodTIFF8(b),/контрольная сумма/);
});
for(const color of [0,2,4,6])test('PNG8 '+color+' to TIFF8 exact samples, DPI and alpha',async()=>{
 const b=sample(127,93,{color,profile:[2,6].includes(color),dpi:[100.3,203.2],sub:true}),copy=Buffer.from(b),m=checkTIFF8Input(b,policy),r=await pilotTIFF8(b,policy,opts,init),v=verifyTIFFSamples(r.bytes,m,8);
 assert.equal(r.metadata.engine,'blood-tiff8');assert.equal(r.metadata.outputDepth,8);assert.equal(v.samples,127*93*m.ch);assert.deepEqual(v.icc,m.icc);assert(Math.abs(v.dpi.x-m.dpi.x)<.0001);assert.deepEqual(b,copy);
 const t=checkTIFFInput(r.bytes,policy,{},8);for(let i=0;i<t.offsets.length;i++){const a=strip(t,i);for(let j=0;j<a.length;j++){let y=i*t.rps+Math.floor(j/(127*m.ch)),x=Math.floor(j/m.ch)%127,k=j%m.ch;assert.equal(a[j],(x*331+y*719+k*16395)&255)}}
});
test('explicit sRGB and untagged input with absent density',async()=>{
 const b=sample(32,32,{profile:false,explicitSRGB:true,dpi:null}),m=checkTIFF8Input(b,policy),r=await pilotTIFF8(b,policy,opts,init);
 assert.equal(r.metadata.iccAssigned,true);assert.deepEqual(verifyTIFFSamples(r.bytes,m,8).icc,standardSRGB());assert.equal(r.metadata.outputDpi,null);
 const plain=sample(32,32,{profile:false,dpi:null}),q=await pilotTIFF8(plain,policy,opts,init);assert.equal(q.metadata.iccPresent,false);assert.equal(q.metadata.outputDpi,null);
});
test('reject cICP, tRNS, nonstandard gamma, significant bits, or pixel aspect',()=>{
 for(const tag of ['tRNS','sBIT','cICP','gAMA','pHYs']){const p=parsePNG(sample(32,32,{profile:false,dpi:null})),data=tag==='tRNS'?new Uint8Array(6):tag==='sBIT'?new Uint8Array([5,5,5]):tag==='cICP'?new Uint8Array([12,16,0,1]):tag==='gAMA'?new Uint8Array([0,0,0,1]):new Uint8Array([0,0,0,1,0,0,0,1,0]);const b=Buffer.concat([SIG,p.list[0].raw,chunk(tag,data),...p.list.slice(1).map(x=>x.raw)]);assert.throws(()=>checkTIFF8Input(b,policy));}
});
test('independent source verification rejects changed sample or ICC',async()=>{
 const b=sample(32,32),m=checkTIFF8Input(b,policy),r=await pilotTIFF8(b,policy,opts,init);let corrupted=r.bytes.slice();const d=new DataView(corrupted.buffer),n=d.getUint16(d.getUint32(4)),off=d.getUint32(4);
 for(let i=0;i<n;i++){const p=off+2+12*i;if(d.getUint16(p)===34675){corrupted[d.getUint32(p+8)+40]^=1;break;}}
 assert.throws(()=>verifyTIFFSamples(corrupted,m,8),/ICC/);
 const p=parsePNG(b),src=decodeRows(p);src.raw[1]^=1;const changed=Buffer.concat([SIG,...p.list.map(c=>c.type==='IDAT'?chunk('IDAT',zlibSync(src.raw)):c.raw)]);assert.throws(()=>verifyTIFFSamples(r.bytes,checkTIFF8Input(changed,policy),8),/сэмпл/);
});
test('resource gate and native output limit',async()=>{const b=sample(32,32);assert(eligibleTIFF8({size:b.length},'PNG','TIFF',opts,policy));assert(canTryBlood({size:b.length},'PNG','TIFF',opts,policy));assert(!canTryBlood({size:b.length},'PNG','TIFF',{resize:100},policy));assert.throws(()=>checkTIFF8Input(b,{...policy,budget:20*1048576}),/памяти/);await assert.rejects(pilotTIFF8(b,policy,{...opts,remaining:1},init),/памяти|лимит результата/);});
test('explicitly consented HDR preparation and native TIFF8 produce correct SDR ICC',async()=>{
 const w=32,h=16,head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=16;head[9]=2;const raw=new Uint8Array((1+w*6)*h);const d=new DataView(raw.buffer);for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++)d.setUint16(y*(1+w*6)+1+x*6+k*2,(x*1331+y*719+k*16395)&65535);
 const b=Buffer.concat([SIG,chunk('IHDR',head),chunk('cICP',Uint8Array.of(12,16,0,1)),chunk('IDAT',zlibSync(raw)),chunk('IEND',new Uint8Array())]);
 const hdr=await makeBloodHDR(await fs.readFile(new URL('../blood-lab/hdr/hdr.wasm',import.meta.url)));
 await assert.rejects(prepareHDRRasterAuto(b,'TIFF',{allowLoss:false,policy,options:opts,init:async()=>hdr}),/Подтвердите/);
 const prep=await prepareHDRRasterAuto(b,'TIFF',{allowLoss:true,policy,options:opts,init:async()=>hdr});assert.equal(prep.engine,'blood-hdr');
 const m=checkTIFF8Input(prep.bytes,policy),r=describeHDRRaster(await pilotTIFF8(prep.bytes,policy,opts,init),prep);assert.equal(r.metadata.sourceDepth,16);assert.equal(r.metadata.outputDepth,8);assert.equal(r.metadata.iccPreserved,false);assert.deepEqual(verifyTIFFSamples(r.bytes,m,8).icc,standardSRGB());
});
