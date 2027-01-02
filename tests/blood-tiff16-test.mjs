import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodTIFF16,checkTIFF16Input,pilotTIFF16,verifyTIFF16,eligibleTIFF16,nativeTIFF16,attachTIFFMetadata} from '../blood-lab/tiff16/core.mjs';
import {chunk,parsePNG,decodeRows} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
const binary=await fs.readFile(new URL('../blood-lab/tiff16/tiff16.wasm',import.meta.url)),e=await makeBloodTIFF16(binary),init=async kind=>{assert.equal(kind,'tiff16');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const SIG=Buffer.from([137,80,78,71,13,10,26,10]);
function sample(w,h,{color=2,profile=true,pq=false,explicitSRGB=false,dpi=[300,200],sub=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=16;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*2,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 for(let y=0;y<h;y++){const start=y*stride;for(let x=0;x<w;x++)for(let k=0;k<ch;k++)d.setUint16(start+1+(x*ch+k)*2,(x*331+y*719+k*16395)&65535);
 if(sub){rows[start]=1;for(let k=stride-1;k>=1+ch*2;k--)rows[start+k]=(rows[start+k]-rows[start+k-ch*2])&255;}}
 const parts=[SIG,chunk('IHDR',head)];
 if(profile)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(pq)parts.push(chunk('cICP',Uint8Array.of(12,16,0,1)));if(explicitSRGB)parts.push(chunk('sRGB',Uint8Array.of(0)));
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,Math.round(dpi[0]/.0254));dd.setUint32(4,Math.round(dpi[1]/.0254));den[8]=1;parts.push(chunk('pHYs',den));}
 parts.push(chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array()));
 return Buffer.concat(parts);
}
test('pinned Blood TIFF16 WASM imports nothing and rejects altered binary',async()=>{
 const mod=await WebAssembly.compile(binary);assert.equal(WebAssembly.Module.imports(mod).length,0);assert.equal(typeof e.png16_to_tiff,'function');
 const b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodTIFF16(b),/контрольная сумма/);
});
for(const color of [0,2,4,6])test('actual 16-bit TIFF output preserves all '+color+' PNG samples including alpha and DPI',async()=>{
 const b=sample(127,93,{color,profile:[2,6].includes(color),dpi:[100.3,203.2],sub:true}),copy=Buffer.from(b),m=checkTIFF16Input(b,policy),r=await pilotTIFF16(b,policy,opts,init),v=verifyTIFF16(r.bytes,m);
 assert.equal(r.metadata.engine,'blood-tiff16');assert.equal(r.metadata.outputDepth,16);assert.equal(v.samples,127*93*m.ch);
 assert.deepEqual(v.icc,m.icc);assert(Math.abs(v.dpi.x-m.dpi.x)<.0001);assert.deepEqual(r.metadata.outputDpi,r.metadata.sourceDpi);assert.deepEqual(b,copy);
});
test('explicit sRGB declaration attaches the corresponding profile; absent ICC and DPI stay absent',async()=>{
 const b=sample(32,32,{profile:false,explicitSRGB:true,dpi:null}),m=checkTIFF16Input(b,policy),r=await pilotTIFF16(b,policy,opts,init),meta=verifyTIFF16(r.bytes,m);
 assert.equal(r.metadata.iccAssigned,true);assert.deepEqual(meta.icc,standardSRGB());assert.equal(meta.dpi,null);
 const b2=sample(32,32,{profile:false,dpi:null}),m2=checkTIFF16Input(b2,policy),r2=await pilotTIFF16(b2,policy,opts,init);assert.equal(verifyTIFF16(r2.bytes,m2).icc,null);
});
test('HDR cICP, transparency key and nonstandard significant bits cannot be silently relabelled',async()=>{
 const b=sample(32,32,{pq:true});await assert.rejects(pilotTIFF16(b,policy,{...opts,allowHDRRaster:true},init),/HDR\/cICP/);
 const plain=sample(32,32),p=parsePNG(plain);
 for(const tag of ['tRNS','sBIT']){const d=tag==='tRNS'?new Uint8Array(6):new Uint8Array([12,12,12]);const input=Buffer.concat([SIG,p.list[0].raw,chunk(tag,d),...p.list.slice(1).map(c=>c.raw)]);assert.throws(()=>checkTIFF16Input(input,policy),/прозрачности|значащая/);}
});
test('independent verifier detects corrupted TIFF metadata or strip samples',async()=>{
 const b=sample(64,24),m=checkTIFF16Input(b,policy),r=await pilotTIFF16(b,policy,opts,init);
 const corrupt=r.bytes.slice();const d=new DataView(corrupt.buffer),ifd=d.getUint32(4),n=d.getUint16(ifd);
 for(let i=0;i<n;i++){let p=ifd+2+12*i;if(d.getUint16(p)===34675){corrupt[d.getUint32(p+8)+40]^=1;break;}}
 assert.throws(()=>verifyTIFF16(corrupt,m),/ICC/);
 const corrupt2=r.bytes.slice();const d2=new DataView(corrupt2.buffer),ifd2=d2.getUint32(4),nn=d2.getUint16(ifd2);
 for(let i=0;i<nn;i++){let p=ifd2+2+12*i;if(d2.getUint16(p)===273){const off=d2.getUint32(p+4)===1?d2.getUint32(p+8):d2.getUint32(d2.getUint32(p+8));corrupt2[off+2]^=127;break;}}
 assert.throws(()=>verifyTIFF16(corrupt2,m));
});
test('resource limits include already-retained results, optional consent not needed for lossless TIFF',async()=>{
 const b=sample(32,32);
 await assert.rejects(pilotTIFF16(b,{...policy,budget:20*1048576},opts,init),/памяти/);
 await assert.rejects(pilotTIFF16(b,policy,{...opts,remaining:1},init),/лимит результата/);
 for(const fn of [eligibleTIFF16,canTryBlood]){assert(fn({size:b.length},'PNG','TIFF',{quality:1},policy));assert(!fn({size:b.length},'PNG','TIFF',{resize:2048},policy));}
 const r=await pilotTIFF16(b,policy,{quality:.9,allowHDRRaster:false},init);assert.equal(r.metadata.outputDepth,16);
});
