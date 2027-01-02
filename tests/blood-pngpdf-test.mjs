import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodPNGPDF,eligiblePNGPDF,checkPNGPDF,nativePNGPDF,verifyPNGPDF,pilotPNGPDF} from '../blood-lab/pngpdf/core.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {chunk} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {PDFDocument,PDFName,PDFRef} from '../vendor/pdf-lib/pdf-lib.mjs';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/pngpdf/pngpdf.wasm'),e=await makeBloodPNGPDF(binary),init=async name=>{assert.equal(name,'pngpdf');return e};
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
function png(w,h,color,{icc=color>=2&&color!==4,dpi=true,depth=8,srgb=false,transparent=false,noise=false,filters=false}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=depth;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*(depth/8),rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);let seed=12345678;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  const i=y*stride+1+(x*ch+k)*(depth/8),val=transparent&&(ch===2||ch===4)&&k===ch-1?0:noise?seed&255:((x*3+y*7+k*32)&255);
  if(depth===8)rows[i]=val;else d.setUint16(i,val*257);
 }
 if(filters){for(let y=0;y<h;y++){const p=y*stride;for(let i=stride-1;i>ch;i--)rows[p+i]=(rows[p+i]-rows[p+i-ch])&255;rows[p]=1}}
 const parts=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head)];if(icc)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(srgb)parts.push(chunk('sRGB',Uint8Array.of(0)));if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,11811);dd.setUint32(4,7874);den[8]=1;parts.push(chunk('pHYs',den));}
 const z=zlibSync(rows,{level:3}),half=z.length>>1;
 return Buffer.concat([...parts,chunk('IDAT',z.subarray(0,half)),chunk('IDAT',z.subarray(half)),chunk('IEND',new Uint8Array())]);
}
test('real native module and tampered WASM rejected',async()=>{assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodPNGPDF(b),/контрольная сумма/);});
for(const color of [0,2,4,6])for(const noise of [false,true])test('PNG layout '+color+' exact sample PDF '+(noise?'noise':'smooth'),async()=>{
 const b=png(127,93,color,{noise,filters:true}),copy=Buffer.from(b),m=checkPNGPDF(b,policy,opts),r=nativePNGPDF(e,b,m),v=await verifyPNGPDF(r,m);
 assert.equal(v.samples,127*93*m.ch);assert.deepEqual(copy,b);
 const doc=await PDFDocument.load(r,{updateMetadata:false}),img=doc.context.lookup(PDFRef.of(4));
 if(m.alpha)assert(img.dict.has(PDFName.of('SMask')));else assert.deepEqual(img.getContents(),m.idat);
 if(m.icc)assert.deepEqual(doc.context.lookup(PDFRef.of(6)).getContents(),m.icc);
 const p=await pilotPNGPDF(b,policy,opts,init);assert.equal(p.metadata.engine,'blood-png-pdf');assert.deepEqual(p.bytes,r);
});
test('fully transparent pixels retain hidden RGB and exact SMask',async()=>{
 const b=png(127,93,6,{transparent:true}),m=checkPNGPDF(b,policy,opts),r=nativePNGPDF(e,b,m);assert.equal((await verifyPNGPDF(r,m)).samples,127*93*4);
});
test('absent DPI defaults to 96, explicit sRGB is labeled, compatible ICC not invented',async()=>{
 const b=png(64,40,2,{icc:false,dpi:false}),r=await pilotPNGPDF(b,policy,opts,init);assert.equal(r.metadata.sourceDpi,null);assert.deepEqual(r.metadata.outputDpi,{x:96,y:96});assert.equal(r.metadata.pdfPage.pageWidth,48);assert.equal(r.metadata.iccPresent,false);
 const t=png(64,40,2,{icc:false,dpi:false,srgb:true}),s=await pilotPNGPDF(t,policy,opts,init);assert.equal(s.metadata.iccPresent,true);assert.equal(s.metadata.iccPreserved,null);
});
test('existing tagged and wide-gamut compatible PNG profiles, exact source densities',async()=>{
 for(const file of ['tagged.png','wide.png']){const b=await get('./fixtures/'+file),m=checkPNGPDF(b,policy,opts),r=await pilotPNGPDF(b,policy,opts,init);assert.equal(r.metadata.iccPreserved,true);assert.deepEqual(r.metadata.sourceDpi,{x:Math.round(m.sourceDpi.x*100)/100,y:Math.round(m.sourceDpi.y*100)/100});}
});
test('16-bit HDR, incompatible gamma, EXIF, resize, quality and memory guards',async()=>{
 assert(eligiblePNGPDF({size:100},'PNG','PDF',opts,policy));assert(canTryBlood({size:100},'PNG','PDF',opts,policy));assert(canTryBlood({size:100},'PNG','PDF',{quality:1},policy));assert(!canTryBlood({size:100},'PNG','PDF',{quality:.75},policy));
 assert.equal(checkPNGPDF(png(32,32,2,{depth:16}),policy,opts).depth,16);assert.throws(()=>checkPNGPDF(png(32,32,2),policy,{...opts,resize:100}),/режим/);
 assert.throws(()=>checkPNGPDF(awaitable(),{...policy,budget:1},opts),/памяти/);function awaitable(){return png(32,32,2)}
 const b=await get('./fixtures/nonstandard-gamma.png');assert.throws(()=>checkPNGPDF(b,policy,opts));
 await assert.rejects(pilotPNGPDF(png(32,32,6),policy,{...opts,remaining:1},init));
});
test('corrupted PDF ICC, color stream, mask and xref rejected',async()=>{
 const m=checkPNGPDF(png(64,42,6),policy,opts),r=nativePNGPDF(e,png(64,42,6),m),doc=await PDFDocument.load(r,{updateMetadata:false});
 for(const id of [4,6,7]){const data=doc.context.lookup(PDFRef.of(id)).getContents(),c=Buffer.from(r),i=c.indexOf(Buffer.from(data));assert(i>=0);c[i+3]^=1;await assert.rejects(verifyPNGPDF(c,m));}
 const c=Buffer.from(r),i=c.lastIndexOf(Buffer.from('startxref\n'));c[i+10]=57;await assert.rejects(verifyPNGPDF(c,m));
});
