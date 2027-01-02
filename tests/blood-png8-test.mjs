import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {checkPNG8Input,pilotPNG8,makeBloodPNG8,verifyPNG8,eligiblePNG8} from '../blood-lab/png8/core.mjs';
import {parsePNG,decodeRows} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/png8/png8.wasm',import.meta.url)),e=await makeBloodPNG8(binary),init=async k=>{assert.equal(k,'png8');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
export function tiffFixture(w,h,{le=true,ch=3,comp=8,predictor=1,profile=ch>=3,dpi=true,unit=2,orientation=1,alpha=2,page=false,extra=null}={}){
 const row=w*ch,rps=Math.min(h,17),n=Math.ceil(h/rps),strips=[];
 for(let s=0;s<n;s++){
  const nr=Math.min(rps,h-s*rps),raw=new Uint8Array(row*nr),d=new DataView(raw.buffer);
  for(let y=0;y<nr;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
   let v=(x*331+(s*rps+y)*719+k*16395)&255;if(predictor===2&&x)v=(v-((x-1)*331+(s*rps+y)*719+k*16395))&255;
   d.setUint8(y*row+(x*ch+k),v);
  }strips.push(comp===1?raw:zlibSync(raw,{level:3}));
 }
 const tags=[],mk=(tag,type,a)=>{const b=new Uint8Array(a.length*(type===3?2:type===4?4:type===5?8:1)),d=new DataView(b.buffer);a.forEach((v,i)=>{if(type===3)d.setUint16(2*i,v,le);else if(type===4)d.setUint32(4*i,v,le);else if(type===5){d.setUint32(8*i,v[0],le);d.setUint32(8*i+4,v[1],le)}else b[i]=v});tags.push({tag,type,n:a.length,b})};
 mk(256,4,[w]);mk(257,4,[h]);mk(258,3,Array(ch).fill(8));mk(259,3,[comp]);mk(262,3,[ch<3?1:2]);mk(273,4,Array(n).fill(0));mk(274,3,[orientation]);mk(277,3,[ch]);mk(278,4,[rps]);mk(279,4,strips.map(s=>s.length));mk(284,3,[1]);mk(317,3,[predictor]);mk(339,3,Array(ch).fill(1));if(ch===2||ch===4)mk(338,3,[alpha]);if(dpi){mk(282,5,[[300,1]]);mk(283,5,[[200,1]]);mk(296,3,[unit])}if(profile)mk(34675,7,Array.from(standardSRGB()));if(extra)mk(...extra);
 tags.sort((a,b)=>a.tag-b.tag);let pos=8+2+tags.length*12+4;for(const t of tags){if(t.b.length>4){t.off=pos;pos+=t.b.length;pos+=(pos%2)}}const offsetTag=tags.find(t=>t.tag===273),od=new DataView(offsetTag.b.buffer);let end=pos;strips.forEach((s,i)=>{od.setUint32(4*i,end,le);end+=s.length});
 const out=new Uint8Array(end),d=new DataView(out.buffer);out.set(le?[73,73]:[77,77]);d.setUint16(2,42,le);d.setUint32(4,8,le);d.setUint16(8,tags.length,le);tags.forEach((t,i)=>{const p=10+12*i;d.setUint16(p,t.tag,le);d.setUint16(p+2,t.type,le);d.setUint32(p+4,t.n,le);if(t.off){d.setUint32(p+8,t.off,le);out.set(t.b,t.off)}else out.set(t.b,p+8)});if(page)d.setUint32(10+tags.length*12,8,le);strips.forEach(s=>{out.set(s,pos);pos+=s.length});return out;
}
export function bmpFixture(w,h,{bits=24,top=false,dpi=true,used=0,compression=0}={}){
 const palette=bits<24?(used||2**bits):0,off=54+palette*4,stride=Math.ceil(w*bits/32)*4,b=new Uint8Array(off+stride*h),d=new DataView(b.buffer);
 b[0]=66;b[1]=77;d.setUint32(2,b.length,true);d.setUint32(10,off,true);d.setUint32(14,40,true);d.setInt32(18,w,true);d.setInt32(22,top?-h:h,true);d.setUint16(26,1,true);d.setUint16(28,bits,true);d.setUint32(30,compression,true);d.setUint32(34,stride*h,true);
 if(dpi){d.setInt32(38,11811,true);d.setInt32(42,7874,true)}d.setUint32(46,used,true);
 for(let i=0;i<palette;i++){const p=54+i*4;b[p]=(i*13)&255;b[p+1]=(i*29+17)&255;b[p+2]=(i*37+41)&255}
 for(let y=0;y<h;y++){const p=off+(top?y:h-1-y)*stride;for(let x=0;x<w;x++){
  if(bits===24){b[p+x*3]=(x*3+y*7)&255;b[p+x*3+1]=(x*5+y*11)&255;b[p+x*3+2]=(x*17+y*23)&255}
  else {const v=(x*3+y*7)%palette;if(bits===8)b[p+x]=v;else if(bits===4)b[p+(x>>1)]|=v<<(x%2===0?4:0);else b[p+(x>>3)]|=v<<(7-x%8);}
 }}
 return b;
}
test('real pinned WASM has no imports and rejects altered binary',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.raster8_to_png,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodPNG8(b),/контрольная сумма/)});
for(const bits of [1,4,8,24])for(const top of [true,false])test('BMP '+bits+' bits '+(top?'top':'bottom')+' exact RGB and DPI',async()=>{
 const b=bmpFixture(127,93,{bits,top}),copy=b.slice(),m=checkPNG8Input(b,'BMP',policy),r=await pilotPNG8(b,'BMP',policy,opts,init),v=verifyPNG8(r.bytes,m),p=parsePNG(r.bytes),rows=decodeRows(p);
 assert.equal(v.samples,127*93*3);assert.equal(r.metadata.engine,'blood-png8');assert.equal(r.metadata.outputDepth,8);assert.equal(v.icc,null);assert(Math.abs(v.dpi.x-300)<.013);assert.deepEqual(b,copy);
 for(let y=0;y<93;y++)for(let x=0;x<127;x++){const i=y*rows.stride+1+x*3,idx=(x*3+y*7)%(2**bits);const rgb=bits===24?[(x*17+y*23)&255,(x*5+y*11)&255,(x*3+y*7)&255]:[(idx*37+41)&255,(idx*29+17)&255,(idx*13)&255];assert.deepEqual(Array.from(rows.raw.subarray(i,i+3)),rgb)}
});
for(const ch of [1,2,3,4])for(const le of [true,false])test('TIFF8 '+ch+' channels '+(le?'LE':'BE')+' exact alpha, samples and ICC',async()=>{
 const b=tiffFixture(127,93,{ch,le,predictor:le?2:1,comp:le?8:1}),copy=b.slice(),m=checkPNG8Input(b,'TIFF',policy),r=await pilotPNG8(b,'TIFF',policy,opts,init),v=verifyPNG8(r.bytes,m);
 assert.equal(v.samples,127*93*ch);assert.equal(r.metadata.engine,'blood-png8');assert.equal(r.metadata.outputDepth,8);assert.deepEqual(v.icc,m.icc);assert(Math.abs(v.dpi.x-300)<.013);assert.deepEqual(b,copy);
 const p=parsePNG(r.bytes),rows=decodeRows(p);for(let y=0;y<93;y++)for(let x=0;x<127;x++)for(let k=0;k<ch;k++)assert.equal(rows.raw[y*rows.stride+1+x*ch+k],(x*331+y*719+k*16395)&255);
});
test('absent BMP density and ICC stay absent; centimetres TIFF supported',async()=>{let b=bmpFixture(32,32,{dpi:false}),r=await pilotPNG8(b,'BMP',policy,opts,init);assert.equal(r.metadata.outputDpi,null);assert.equal(r.metadata.iccPresent,false);b=tiffFixture(32,32,{unit:3,profile:false});r=await pilotPNG8(b,'TIFF',policy,opts,init);assert.deepEqual(r.metadata.outputDpi,{x:762,y:508})});
test('reject unknown metadata, BMP compression/masks, malformed palettes, TIFF multipage/alpha and unusual orientation',()=>{
 for(const b of [bmpFixture(32,32,{compression:1}),bmpFixture(32,32,{bits:32})])assert.throws(()=>checkPNG8Input(b,'BMP',policy));
 let b=bmpFixture(32,32,{bits:4});b[57]=1;assert.throws(()=>checkPNG8Input(b,'BMP',policy),/альфа/);
 for(const cfg of [{orientation:6},{page:true},{ch:4,alpha:1},{extra:[320,3,[1,2,3]]},{comp:5},{unit:1}])assert.throws(()=>checkPNG8Input(tiffFixture(32,32,cfg),'TIFF',policy));
});
test('independent source verification rejects changed PNG sample or metadata',async()=>{const a=bmpFixture(32,32),m=checkPNG8Input(a,'BMP',policy),r=await pilotPNG8(a,'BMP',policy,opts,init);a[m.off]^=1;assert.throws(()=>verifyPNG8(r.bytes,m),/пиксель/);const other=bmpFixture(32,32,{dpi:false}),v=await pilotPNG8(other,'BMP',policy,opts,init);assert.throws(()=>verifyPNG8(v.bytes,m),/DPI/);});
test('resource gate and output cap',async()=>{let b=bmpFixture(32,32);assert(eligiblePNG8({size:b.length},'BMP','PNG',opts,policy));assert(canTryBlood({size:20*1048576},'BMP','PNG',opts,policy));assert(!canTryBlood({size:25*1048576},'BMP','PNG',opts,policy));assert(!canTryBlood({size:b.length},'BMP','PNG',{resize:100},policy));assert.throws(()=>checkPNG8Input(b,'BMP',{...policy,budget:20*1048576}),/памяти/);await assert.rejects(pilotPNG8(b,'BMP',policy,{...opts,remaining:1},init),/памяти|лимит результата/);});
