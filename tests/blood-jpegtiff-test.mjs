import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {makeBloodJPEGTIFF,checkJPEGTIFF,pilotJPEGTIFF,eligibleJPEGTIFF,nativeJPEGTIFF} from '../blood-lab/jpegtiff/core.mjs';
import {verifyTIFFSamples} from '../blood-lab/tiff16/core.mjs';
import {checkTIFFInput,strip} from '../blood-lab/png16/core.mjs';
import {makeBloodJPEG,bloodDecode,diff} from '../blood-lab/jpeg/core.mjs';
import {orientXY} from '../blood-lab/jpeg/png-convert.mjs';
import {canTryBlood} from '../blood-jpeg-client.mjs';
import {initJPEGMagick} from '../blood-lab/jpeg/magick.mjs';
import {convertMagick} from '../magick-core.js';
import {chunk} from '../png-depth.mjs';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {ImageMagick,MagickReadSettings} from '../vendor/magick/index.js';
const get=p=>fs.readFile(new URL(p,import.meta.url));
const binary=await get('../blood-lab/jpegtiff/jpegtiff.wasm'),e=await makeBloodJPEGTIFF(binary),decoder=await makeBloodJPEG(await get('../blood-lab/jpeg/jpeg.wasm'));
const policy={mobile:true,maxPixels:16_000_000,maxSide:16384,budget:160*1048576},opts={quality:.9,remaining:100*1048576};
const init=async kind=>{assert.equal(kind,'jpegtiff');return e};
const tagged=await get('./fixtures/tagged.jpg');
function withOrientation(b,o){
 const ex=Buffer.alloc(32);ex.write('Exif\0\0',0,'binary');ex.write('II',6);ex.writeUInt16LE(42,8);ex.writeUInt32LE(8,10);ex.writeUInt16LE(1,14);ex.writeUInt16LE(274,16);ex.writeUInt16LE(3,18);ex.writeUInt32LE(1,20);ex.writeUInt16LE(o,24);
 return Buffer.concat([b.subarray(0,2),Buffer.from([255,225,0,34]),ex,b.subarray(2)]);
}
function exactAgainstDecoder(r,b){
 const expected=checkJPEGTIFF(b,policy,opts),{p,ch,jpeg}=expected,t=checkTIFFInput(r.bytes,policy,{},8);
 assert.equal(t.ch,ch);assert.equal(r.width,p.width);assert.equal(r.height,p.height);
 const {pixels}=bloodDecode(decoder,b,jpeg);
 for(let i=0;i<t.offsets.length;i++){
  const a=strip(t,i);for(let j=0;j<a.length;j++){
   const oy=i*t.rps+Math.floor(j/(p.width*ch)),ox=Math.floor(j/ch)%p.width,k=j%ch;
   const [sx,sy]=orientXY(ox,oy,jpeg.width,jpeg.height,jpeg.orientation);
   assert.equal(a[j],pixels[(sy*jpeg.width+sx)*4+k]);
  }
 }
 assert.deepEqual(t.icc,expected.icc);assert.equal(r.metadata.outputDepth,8);
}
test('pinned Blood JPEG TIFF module has no imports and rejects alteration',async()=>{
 assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(binary)).length,0);
 assert.equal(typeof e.jpeg_to_tiff,'function');let b=Uint8Array.from(binary);b[0]^=1;await assert.rejects(makeBloodJPEGTIFF(b),/контрольная сумма/);
});
for(let o=1;o<=8;o++)test('JPEG EXIF orientation '+o+' exact TIFF samples and asymmetric DPI',async()=>{
 const b=withOrientation(tagged,o),copy=Buffer.from(b),r=await pilotJPEGTIFF(b,policy,opts,init);
 exactAgainstDecoder(r,b);assert.deepEqual(r.metadata.outputDpi,o>=5?{x:200,y:300}:{x:300,y:200});
 assert.equal(r.metadata.profileBytes,588);assert.deepEqual(b,copy);
});
test('baseline/progressive chroma sampling, gray, and tagged input',async()=>{
 const files=await fs.readdir(new URL('./fixtures/blood-pilot',import.meta.url));
 for(const name of files){const b=await get('./fixtures/blood-pilot/'+name),r=await pilotJPEGTIFF(b,policy,opts,init);exactAgainstDecoder(r,b);}
});
test('native result independently matches existing ImageMagick TIFF',async()=>{
 await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
 const rgba=b=>ImageMagick.read(b,new MagickReadSettings({format:'TIFF'}),im=>im.getPixels(p=>p.toByteArray(0,0,im.width,im.height,'RGBA')));
 const files=['tagged.jpg',...(await fs.readdir(new URL('./fixtures/blood-pilot',import.meta.url))).map(n=>'blood-pilot/'+n)];
 for(const name of files){
  const b=await get('./fixtures/'+name),r=await pilotJPEGTIFF(b,policy,opts,init),old=convertMagick(b,'JPEG','TIFF',opts,policy);
  assert.deepEqual(diff(rgba(r.bytes),rgba(old.bytes)),{exact:100,over2:0,mean:0,max:0,alpha:0});
  assert.deepEqual(r.metadata.outputDpi,old.metadata.outputDpi);
 }
});
test('missing DPI and ICC are not invented',async()=>{
 const b=await get('../blood-lab/jpeg/sample.jpg'),r=await pilotJPEGTIFF(b,policy,opts,init);
 assert.equal(r.metadata.outputDpi,null);assert.equal(r.metadata.iccPresent,false);
});
test('independent verifier rejects altered reference sample and malformed native TIFF',()=>{
 const m=checkJPEGTIFF(tagged,policy,opts),r=nativeJPEGTIFF(e,tagged,m);
 assert.equal(verifyTIFFSamples(r.bytes,m,8,r.source).samples,140*80*3);
 r.source.raw[1]^=1;assert.throws(()=>verifyTIFFSamples(r.bytes,m,8,r.source),/сэмпл/);
 const changed=r.bytes.slice();changed[0]^=1;assert.throws(()=>verifyTIFFSamples(changed,m,8,r.source),/TIFF/);
});
test('guardrails resource budget, unsupported JPEG and no output override',async()=>{
 assert(eligibleJPEGTIFF({size:tagged.length},'JPEG','TIFF',opts,policy));
 assert(canTryBlood({size:tagged.length},'JPEG','TIFF',opts,policy));
 assert(!canTryBlood({size:tagged.length},'JPEG','TIFF',{resize:100},policy));
 assert.throws(()=>checkJPEGTIFF(Buffer.concat([tagged,Buffer.from([0])]),policy),/полного/);
 assert.throws(()=>checkJPEGTIFF(tagged,{...policy,budget:1}),/памяти/);
 await assert.rejects(pilotJPEGTIFF(tagged,policy,{...opts,remaining:1},init),/памяти|лимит результата/);
});

test('adaptive TIFF compression skips high-entropy JPEG and compresses a smooth raster',async()=>{
 await initJPEGMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>get('../vendor/magick/magick.wasm.part'+p)))));
 const w=256,h=192,stride=w*3+1,head=new Uint8Array(13),d=new DataView(head.buffer);
 d.setUint32(0,w);d.setUint32(4,h);head[8]=8;head[9]=2;
 for(const noisy of [true,false]){
  let s=12345;const rows=new Uint8Array(stride*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++){
   s^=s<<13;s^=s>>>17;s^=s<<5;rows[y*stride+1+x*3+k]=noisy?s&255:(x>>3)+(y>>3)*3+k*32;
  }
  const b=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',zlibSync(rows)),chunk('IEND',new Uint8Array())]);
  const jpeg=convertMagick(b,'PNG','JPEG',opts,policy).bytes;
  const r=await pilotJPEGTIFF(jpeg,policy,opts,init);
  assert.match(r.metadata.note,noisy?/без сжатия/:/Deflate/);exactAgainstDecoder(r,jpeg);
 }
});
