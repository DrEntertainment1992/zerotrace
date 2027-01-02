import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodPNGPDF,checkPNGPDF,nativePNGPDF,verifyPNGPDF,pilotPNGPDF} from '../blood-lab/pngpdf/core.mjs';
import {chunk,parsePNG,export16PDF,decodeRows} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {PDFDocument,PDFRef,PDFName} from '../vendor/pdf-lib/pdf-lib.mjs';
const binary=await fs.readFile(new URL('../blood-lab/pngpdf/pngpdf.wasm',import.meta.url)),e=await makeBloodPNGPDF(binary),init=async name=>{assert.equal(name,'pngpdf');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const SIG=Buffer.from([137,80,78,71,13,10,26,10]);
function sample(w,h,{color=2,profile=[2,6].includes(color),pq=false,explicitSRGB=false,dpi=[300,200],sub=false,transparent=false,noise=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=16;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*2,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);let seed=12345678;
 for(let y=0;y<h;y++){const start=y*stride;for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  d.setUint16(start+1+(x*ch+k)*2,transparent&&(color===4||color===6)&&k===ch-1?0:noise?seed&65535:(x*331+y*719+k*16395)&65535);
 }if(sub){rows[start]=1;for(let k=stride-1;k>=1+ch*2;k--)rows[start+k]=(rows[start+k]-rows[start+k-ch*2])&255;}}
 const parts=[SIG,chunk('IHDR',head)];
 if(profile)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(pq)parts.push(chunk('cICP',Uint8Array.of(12,16,0,1)));if(explicitSRGB)parts.push(chunk('sRGB',Uint8Array.of(0)));
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,Math.round(dpi[0]/.0254));dd.setUint32(4,Math.round(dpi[1]/.0254));den[8]=1;parts.push(chunk('pHYs',den));}
 const z=zlibSync(rows,{level:3}),half=z.length>>1;
 return Buffer.concat([...parts,chunk('IDAT',z.subarray(0,half)),chunk('IDAT',z.subarray(half)),chunk('IEND',new Uint8Array())]);
}
for(const color of [0,2,4,6])for(const noise of [false,true])test('PNG16 PDF exact '+color+' '+(noise?'noise':'sub-filtered'),async()=>{
 const b=sample(127,93,{color,noise,sub:!noise}),copy=Buffer.from(b),m=checkPNGPDF(b,policy,opts),r=await pilotPNGPDF(b,policy,opts,init);
 assert.equal(r.metadata.engine,'blood-png16-pdf');assert.equal(r.metadata.outputDepth,16);assert.equal(r.metadata.sourceDepth,16);assert.deepEqual(r.metadata.outputDpi,{x:300,y:200});
 assert.equal((await verifyPNGPDF(r.bytes,m)).samples,127*93*m.ch);assert.deepEqual(copy,b);
 const doc=await PDFDocument.load(r.bytes,{updateMetadata:false}),x=doc.context.lookup(PDFRef.of(4)),n=PDFName.of;
 assert.equal(x.dict.get(n('BitsPerComponent')).toString(),'16');
 if(!m.alpha)assert.deepEqual(x.getContents(),m.idat);
 else{const a=doc.context.lookup(PDFRef.of(m.icc?7:6));assert.equal(a.dict.get(n('BitsPerComponent')).toString(),'16');}
});
test('fully transparent PNG16 retains hidden color',async()=>{const b=sample(64,32,{color:6,transparent:true}),m=checkPNGPDF(b,policy,opts),r=nativePNGPDF(e,b,m);assert.equal((await verifyPNGPDF(r,m)).samples,64*32*4)});
test('explicit sRGB profile and absent DPI',async()=>{
 const b=sample(64,32,{color:2,profile:false,explicitSRGB:true,dpi:null}),r=await pilotPNGPDF(b,policy,opts,init);assert.equal(r.metadata.iccPresent,true);assert.equal(r.metadata.iccPreserved,null);assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});
});
test('HDR16 remains lossless former PDF attachment route',async()=>{
 const b=sample(64,32,{color:6,pq:true});assert.throws(()=>checkPNGPDF(b,policy,opts),/HDR\/cICP/);
 const r=await export16PDF(b,true,{preserveHDR:true});assert.equal(r.metadata.pdfHDRArchive,true);assert.equal(r.metadata.sourceDepth,16);
 const doc=await PDFDocument.load(r.bytes,{updateMetadata:false});assert(doc.catalog.has(PDFName.of('Names')));
});
test('EXIF, color-key, invalid gamma and memory gate unchanged',async()=>{
 const b=sample(64,32),p=parsePNG(b);
 for(const tag of ['tRNS','sBIT']){const d=tag==='tRNS'?new Uint8Array(6):new Uint8Array([12,12,12]);const input=Buffer.concat([SIG,p.list[0].raw,chunk(tag,d),...p.list.slice(1).map(c=>c.raw)]);assert.throws(()=>checkPNGPDF(input,policy,opts));}
 assert.throws(()=>checkPNGPDF(b,{...policy,budget:1},opts),/памяти/);await assert.rejects(pilotPNGPDF(b,policy,{...opts,remaining:1},init));
});
test('corrupted 16-bit streams, ICC, bit depth and xref rejected',async()=>{
 const b=sample(64,32,{color:6}),m=checkPNGPDF(b,policy,opts),r=nativePNGPDF(e,b,m),doc=await PDFDocument.load(r,{updateMetadata:false});
 for(const id of [4,6,7]){const data=doc.context.lookup(PDFRef.of(id)).getContents(),c=Buffer.from(r),i=c.indexOf(Buffer.from(data));assert(i>=0);c[i+3]^=1;await assert.rejects(verifyPNGPDF(c,m));}
 const c=Buffer.from(r),i=c.indexOf(Buffer.from('/BitsPerComponent 16'));assert(i>=0);c[i+18]=56;await assert.rejects(verifyPNGPDF(c,m));
});
