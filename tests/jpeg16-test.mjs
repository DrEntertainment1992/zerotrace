import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {parsePNG,chunk,decodeRows,dpiOf,pngICC,codedSample} from '../png-depth.mjs';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {prepareJPEG16,describeJPEG16} from '../jpeg16.mjs';
import {initMagick,convertMagick} from '../magick-core.js';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const sig=Uint8Array.of(137,80,78,71,13,10,26,10);
function src(w,h,{hdr=false,alpha=false,icc=true,cicp=hdr?[12,16,0,1]:null}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=16;head[9]=alpha?6:2;
 const ch=alpha?4:3,stride=w*ch*2+1,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*stride+1+x*ch*2;
  const r=x===0?0:Math.round((hdr?codedSample((x/(w-1))*.1,16):x/(w-1))*65535);
  for(let k=0;k<3;k++)d.setUint16(i+2*k,r);
  if(alpha)d.setUint16(i+6,x===0?0:65535);
 }
 const dpi=new Uint8Array(9),dv=new DataView(dpi.buffer);dv.setUint32(0,3780);dv.setUint32(4,3780);dpi[8]=1;
 return new Uint8Array(Buffer.concat([sig,chunk('IHDR',head),...(icc?[chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())]))]:[]),...(cicp?[chunk('cICP',Uint8Array.from(cicp))]:[]),chunk('pHYs',dpi),chunk('IDAT',zlibSync(rows)),chunk('IEND',new Uint8Array())]));
}
const mobile={mobile:true,maxSide:8192,maxPixels:16_000_000,budget:160*1024**2};
await initMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>fs.readFile(new URL('../vendor/magick/magick.wasm.part'+p,import.meta.url))))),mobile);
test('16-bit JPEG path requires explicit opt-in and preserves SDR ICC/DPI',()=>{
 const b=src(64,32),p=parsePNG(b);
 assert.throws(()=>prepareJPEG16(b,{mobile:true}),/разрешите/);
 const q=prepareJPEG16(b,{allowLoss:true,mobile:true}),a=parsePNG(q.bytes);
 assert.equal(a.depth,8);assert.deepEqual(pngICC(a),pngICC(p));assert.deepEqual(dpiOf(a),dpiOf(p));assert.equal(q.colorConverted,false);
 let r=describeJPEG16(convertMagick(q.bytes,'PNG','JPEG',{quality:1,jpeg16RGB:true},mobile),q);
 assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});assert.equal(r.metadata.iccPreserved,true);assert.equal(r.metadata.sourceDepth,16);assert.equal(r.width,64);
});
test('P3 PQ HDR converts real samples to SDR before encoding: neutral ramp, tagged sRGB, no HDR relabel',()=>{
 const b=src(128,24,{hdr:true,alpha:true}),p=parsePNG(b),q=prepareJPEG16(b,{allowLoss:true,mobile:true}),a=parsePNG(q.bytes);
 assert.equal(a.depth,8);assert.deepEqual(pngICC(a),standardSRGB());assert.deepEqual(dpiOf(a),dpiOf(p));assert.equal(q.hdr,true);assert.equal(q.colorConverted,true);
 assert.ok(!a.list.some(c=>['cICP','mDCv','cLLi','eXIf'].includes(c.type)));
 const {raw}=decodeRows(a);assert.deepEqual(Array.from(raw.subarray(1,5)),[0,0,0,0]);const row=Array.from(raw.subarray(1,1+128*4));
 for(let x=1;x<128;x++){let k=x*4;assert.ok(row[k]>=row[k-4]);assert.ok(Math.max(row[k],row[k+1],row[k+2])-Math.min(row[k],row[k+1],row[k+2])<=1);}
 assert.ok(row[4*127]>240);assert.ok(row[4*10]>100);
 let r=describeJPEG16(convertMagick(q.bytes,'PNG','JPEG',{quality:1,jpeg16RGB:true},mobile),q);
 assert.equal(r.metadata.iccPreserved,false);assert.equal(r.metadata.jpegColorMode,'converted');assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});
 const out=ImageMagick.read(r.bytes,new MagickReadSettings({format:'JPEG'}),im=>({icc:im.getColorProfile().data.slice(),color:im.getPixels(p=>p.getColor(0,0))}));
 assert.deepEqual(out.icc,standardSRGB());assert.ok(out.color.r>245&&out.color.g>245&&out.color.b>245);
});
test('PNG screenshot 1284×2778, 16-bit P3 PQ + ICC → actual JPEG',()=>{
 const b=src(1284,2778,{hdr:true}),q=prepareJPEG16(b,{allowLoss:true,mobile:true});
 const r=describeJPEG16(convertMagick(q.bytes,'PNG','JPEG',{quality:.9,jpeg16RGB:true},mobile),q);
 assert.equal(r.width,1284);assert.equal(r.height,2778);assert.equal(r.bytes[0],255);assert.equal(r.bytes[1],216);assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});assert.equal(r.metadata.profileBytes,588);
});
test('unsupported cICP and allocated size are not bypassed by consent',()=>{
 assert.throws(()=>prepareJPEG16(src(12,12,{cicp:[99,16,0,1]}),{allowLoss:true,mobile:true}),/99\/16\/0\/1/);
});
