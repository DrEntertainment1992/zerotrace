import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {checkPNG16Input,pilotPNG16,makeBloodPNG16,verifyPNG16,eligiblePNG16} from '../blood-lab/png16/core.mjs';
import {parsePNG,decodeRows} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/png16/png16.wasm',import.meta.url)),e=await makeBloodPNG16(binary),init=async k=>{assert.equal(k,'png16');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
export function fixture(w,h,{le=true,ch=3,comp=8,predictor=1,profile=ch>=3,dpi=true,unit=2,orientation=1,alpha=2,page=false,extra=null}={}){
 const row=w*ch*2,rps=Math.min(h,17),n=Math.ceil(h/rps),strips=[];
 for(let s=0;s<n;s++){
  const nr=Math.min(rps,h-s*rps),raw=new Uint8Array(row*nr),d=new DataView(raw.buffer);
  for(let y=0;y<nr;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
   let v=(x*331+(s*rps+y)*719+k*16395)&65535;if(predictor===2&&x)v=(v-((x-1)*331+(s*rps+y)*719+k*16395))&65535;
   d.setUint16(y*row+2*(x*ch+k),v,le);
  }strips.push(comp===1?raw:zlibSync(raw,{level:3}));
 }
 const tags=[],mk=(tag,type,a)=>{const b=new Uint8Array(a.length*(type===3?2:type===4?4:type===5?8:1)),d=new DataView(b.buffer);a.forEach((v,i)=>{if(type===3)d.setUint16(2*i,v,le);else if(type===4)d.setUint32(4*i,v,le);else if(type===5){d.setUint32(8*i,v[0],le);d.setUint32(8*i+4,v[1],le)}else b[i]=v});tags.push({tag,type,n:a.length,b})};
 mk(256,4,[w]);mk(257,4,[h]);mk(258,3,Array(ch).fill(16));mk(259,3,[comp]);mk(262,3,[ch<3?1:2]);mk(273,4,Array(n).fill(0));mk(274,3,[orientation]);mk(277,3,[ch]);mk(278,4,[rps]);mk(279,4,strips.map(s=>s.length));mk(284,3,[1]);mk(317,3,[predictor]);mk(339,3,Array(ch).fill(1));if(ch===2||ch===4)mk(338,3,[alpha]);if(dpi){mk(282,5,[[300,1]]);mk(283,5,[[200,1]]);mk(296,3,[unit])}if(profile)mk(34675,7,Array.from(standardSRGB()));if(extra)mk(...extra);
 tags.sort((a,b)=>a.tag-b.tag);let pos=8+2+tags.length*12+4;for(const t of tags){if(t.b.length>4){t.off=pos;pos+=t.b.length;pos+=(pos%2)}}const offsetTag=tags.find(t=>t.tag===273),od=new DataView(offsetTag.b.buffer);let end=pos;strips.forEach((s,i)=>{od.setUint32(4*i,end,le);end+=s.length});
 const out=new Uint8Array(end),d=new DataView(out.buffer);out.set(le?[73,73]:[77,77]);d.setUint16(2,42,le);d.setUint32(4,8,le);d.setUint16(8,tags.length,le);tags.forEach((t,i)=>{const p=10+12*i;d.setUint16(p,t.tag,le);d.setUint16(p+2,t.type,le);d.setUint32(p+4,t.n,le);if(t.off){d.setUint32(p+8,t.off,le);out.set(t.b,t.off)}else out.set(t.b,p+8)});if(page)d.setUint32(10+tags.length*12,8,le);strips.forEach(s=>{out.set(s,pos);pos+=s.length});return out;
}
test('real pinned WASM has no imports and rejects altered binary',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.tiff16_to_png,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodPNG16(b),/контрольная сумма/)});
for(const ch of [1,2,3,4])for(const le of [true,false])test('exact unsigned TIFF16 -> PNG16 '+ch+' channels '+(le?'LE':'BE'),async()=>{
 const b=fixture(127,93,{ch,le,predictor:le?2:1,comp:le?8:1}),copy=b.slice(),m=checkPNG16Input(b,policy),r=await pilotPNG16(b,policy,opts,init),v=verifyPNG16(r.bytes,m);
 assert.equal(v.samples,127*93*ch);assert.equal(r.metadata.engine,'blood-png16');assert.equal(r.metadata.outputDepth,16);assert.deepEqual(v.icc,m.icc);assert(Math.abs(v.dpi.x-300)<.013);assert.deepEqual(b,copy);
 const p=parsePNG(r.bytes),rows=decodeRows(p),d=new DataView(rows.raw.buffer);for(let y=0;y<93;y++)for(let x=0;x<127;x++)for(let k=0;k<ch;k++)assert.equal(d.getUint16(y*rows.stride+1+(x*ch+k)*2),(x*331+y*719+k*16395)&65535);
});
test('centimetres DPI and untagged ICC; absent density remains absent',async()=>{let b=fixture(32,32,{unit:3,profile:false}),r=await pilotPNG16(b,policy,opts,init);assert.equal(r.metadata.outputDpi.x,762);assert.equal(r.metadata.outputDpi.y,508);b=fixture(32,32,{dpi:false,profile:false});r=await pilotPNG16(b,policy,opts,init);assert.equal(r.metadata.outputDpi,null);assert.equal(r.metadata.iccPresent,false)});
test('unsupported orientation, multipage, associated alpha, metadata or compression rejected',()=>{for(const cfg of [{orientation:6},{page:true},{ch:4,alpha:1},{extra:[320,3,[1,2,3]]},{comp:5},{unit:1}])assert.throws(()=>checkPNG16Input(fixture(32,32,cfg),policy));});
test('independent source verification rejects changed PNG sample or metadata',async()=>{const a=fixture(32,32),m=checkPNG16Input(a,policy),r=await pilotPNG16(a,policy,opts,init),other=fixture(32,32,{profile:false}),v=await pilotPNG16(other,policy,opts,init);assert.throws(()=>verifyPNG16(v.bytes,m),/ICC/);let b=fixture(32,32,{comp:1});const q=checkPNG16Input(b,policy);b[q.offsets[0]]^=1;assert.throws(()=>verifyPNG16(r.bytes,q),/сэмпл/);});
test('resource gate and output cap, no explicit SDR consent needed',async()=>{let b=fixture(32,32);assert(eligiblePNG16({size:b.length},'TIFF','PNG',opts,policy));assert(canTryBlood({size:20*1048576},'TIFF','PNG',opts,policy));assert(!canTryBlood({size:25*1048576},'TIFF','PNG',opts,policy));assert(!canTryBlood({size:b.length},'TIFF','PNG',{resize:100},policy));assert.throws(()=>checkPNG16Input(b,{...policy,budget:20*1048576}),/памяти/);await assert.rejects(pilotPNG16(b,policy,{...opts,remaining:1},init),/памяти|лимит результата/);});
