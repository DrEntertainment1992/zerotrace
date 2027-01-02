import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {parsePNG,chunk,decodeRows,dpiOf,pngICC} from '../png-depth.mjs';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {prepareJPEG16} from '../jpeg16.mjs';
import {prepareHDRRaster,prepareHDRRasterAuto} from '../hdr-convert.mjs';
import {makeBloodHDR,prepareBloodHDR,checkBloodHDR,nativeHDRRows} from '../blood-lab/hdr/core.mjs';
import {pilotPNGJPEG,makeBloodPNGJPEG} from '../blood-lab/pngjpeg/core.mjs';
const binary=await fs.readFile(new URL('../blood-lab/hdr/hdr.wasm',import.meta.url)),e=await makeBloodHDR(binary),init=async key=>{assert.equal(key,'hdr');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576,allowHDRRaster:true};
const sig=Uint8Array.of(137,80,78,71,13,10,26,10);
export function fixture(w,h,{prim=12,t=16,alpha=false,pattern='gradient',icc=true,tag=true,sub=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=16;head[9]=alpha?6:2;
 const ch=alpha?4:3,stride=w*ch*2+1,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);let seed=12345678;
 for(let y=0;y<h;y++){const start=y*stride;for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  let sample=pattern==='random'?seed>>>16:(x*331+y*719+k*16395)&65535;
  if(pattern==='neutral')sample=(x+y*w)&65535;
  d.setUint16(start+1+(x*ch+k)*2,sample);
 }if(sub){rows[start]=1;for(let k=stride-1;k>=1+ch*2;k--)rows[start+k]=(rows[start+k]-rows[start+k-ch*2])&255}}
 const dpi=new Uint8Array(9),dv=new DataView(dpi.buffer);dv.setUint32(0,3950);dv.setUint32(4,8000);dpi[8]=1;
 return new Uint8Array(Buffer.concat([sig,chunk('IHDR',head),...(icc?[chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())]))]:[]),...(tag?[chunk('cICP',Uint8Array.of(prim,t,0,1))]:[]),chunk('pHYs',dpi),chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array())]));
}
export function compare(a,b){let max=0,changed=0,sum=0;assert.equal(a.length,b.length);for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);max=Math.max(max,d);if(d)changed++;sum+=d}return {max,changed,mean:sum/a.length,total:a.length}}
test('real pinned HDR WASM has no imports and rejects altered binary',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);assert.equal(typeof e.hdr_to_rows,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodHDR(b),/контрольная сумма/)});
for(const prim of [1,9,12])for(const t of [1,13,16,18])test('Blood matches reference cICP '+prim+'/'+t,async()=>{
 const b=fixture(256,257,{prim,t,alpha:true,pattern:'random',sub:true}),copy=b.slice(),r=await prepareBloodHDR(b,policy,opts,init),old=prepareJPEG16(b,{allowLoss:true,mobile:true}),a=parsePNG(r.bytes),o=parsePNG(old.bytes);
 const d=compare(decodeRows(a).raw,decodeRows(o).raw);console.log('comparison',prim,t,d);assert.equal(d.max,0);
 assert.equal(r.engine,'blood-hdr');assert.deepEqual(pngICC(a),standardSRGB());assert.deepEqual(dpiOf(a),dpiOf(o));assert.deepEqual(b,copy);
});
test('all 65536 neutral codes exercised, including PQ reference white and clipping',async()=>{
 const b=fixture(256,256,{prim:12,t:16,pattern:'neutral'}),r=await prepareBloodHDR(b,policy,opts,init),old=prepareJPEG16(b,{allowLoss:true,mobile:true});
 assert.equal(compare(decodeRows(parsePNG(r.bytes)).raw,decodeRows(parsePNG(old.bytes)).raw).max,0);
});
test('consent, existing target DPI/ICC policy and fallback remain intact',async()=>{
 const b=fixture(64,32,{alpha:true});
 await assert.rejects(prepareHDRRasterAuto(b,'JPEG',{policy,init}),/Подтвердите/);
 for(const target of ['JPEG','TIFF','WebP','AVIF','ICO']){
  const r=await prepareHDRRasterAuto(b,target,{allowLoss:true,policy,options:opts,init}),old=prepareHDRRaster(b,target,{allowLoss:true,mobile:true});
  assert.equal(r.engine,'blood-hdr');assert.equal(compare(decodeRows(parsePNG(r.bytes)).raw,decodeRows(parsePNG(old.bytes)).raw).max,0);
  assert.deepEqual(dpiOf(parsePNG(r.bytes)),dpiOf(parsePNG(old.bytes)));assert.deepEqual(pngICC(parsePNG(r.bytes)),pngICC(parsePNG(old.bytes)));
 }
 const fallback=await prepareHDRRasterAuto(b,'JPEG',{allowLoss:true,policy,options:opts,init:async()=>{throw Error('failed')}});assert.equal(fallback.engine,undefined);
 const sdr=fixture(64,32,{tag:false});assert.throws(()=>checkBloodHDR(sdr,policy),/cICP/);
 const bad=fixture(16,16,{prim:99});await assert.rejects(prepareHDRRasterAuto(bad,'JPEG',{allowLoss:true,policy,init}),/99\/16\/0\/1/);
 assert.throws(()=>checkBloodHDR(b,{...policy,budget:20*1048576}),/памяти/);
});
test('production JPEG path uses native HDR and native JPEG, preserving explicit disclosure',async()=>{
 const jpeg=await makeBloodPNGJPEG(await fs.readFile(new URL('../blood-lab/pngjpeg/pngjpeg.wasm',import.meta.url)));
 const b=fixture(320,180,{prim:12,t:16,pattern:'neutral'}),r=await pilotPNGJPEG(b,policy,opts,async k=>k==='hdr'?e:jpeg);
 assert.equal(r.metadata.engine,'blood-png-jpeg');assert.match(r.metadata.note,/Blood: обработка цвета HDR/);assert.equal(r.metadata.sourceDepth,16);assert.equal(r.metadata.iccPreserved,false);
});
