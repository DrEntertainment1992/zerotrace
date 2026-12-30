import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {initMagick,convertMagick} from '../magick-core.js';
import {detectBytes,imageInfo,planSize} from '../formats.js';
import {inspectPDFColor,isStandardSRGB} from '../pdf-color.js';
const root=new URL('../',import.meta.url),read=n=>fs.readFile(new URL('tests/fixtures/'+n,root));
await initMagick(Buffer.concat(await Promise.all(['0','1'].map(p=>fs.readFile(new URL('vendor/magick/magick.wasm.part'+p,root))))));
let ok=0,bad=0;
async function test(name,fn){try{await fn();console.log('PASS',name);ok++}catch(e){console.error('FAIL',name,e.message);bad++}}
const cv=async(n,t,o={})=>{let b=await read(n),from=detectBytes(b,n);planSize(imageInfo(b,from),o);return convertMagick(b,from,t,o)};
for(const n of ['tagged.png','tagged.jpg','tagged.tiff','wide.png'])for(const to of ['PNG','JPEG','TIFF','PDF']){
 await test(n+' → '+to,async()=>{let r=await cv(n,to);assert.equal(r.metadata.iccPreserved,true);assert.deepEqual(r.metadata.outputDpi,r.metadata.sourceDpi);assert.equal(r.width,140);assert.equal(r.height,80);if(to==='PDF')assert.ok(r.metadata.pdfPage.pageWidth>0)});
}
for(const t of ['WebP','AVIF','ICO'])await test('block incompatible tagged PNG → '+t,()=>assert.rejects(cv('tagged.png',t)));
for(const t of ['WebP','AVIF','ICO'])await test('untagged PNG → '+t,async()=>{let r=await cv('untagged.png',t);assert.ok(r.bytes.length>0);assert.equal(r.metadata.iccPresent,false)});
for(const n of ['sample.avif','sample.heic','sample.gif','sample.bmp','sample.ico'])await test(n+' → PNG',async()=>assert.ok((await cv(n,'PNG')).bytes.length>0));
await test('12MP JPEG, reduce to 2048px',async()=>{let r=await cv('large.jpg','PNG',{resize:2048});assert.equal(r.width,2048);assert.equal(r.height,1536);assert.deepEqual(r.metadata.outputDpi,{x:300,y:300});assert.equal(r.metadata.iccPreserved,true)});
await test('16-bit preflight',async()=>assert.equal(imageInfo(await read('16bit.png'),'PNG').bits[0],16));
await test('nonstandard gamma without ICC rejected',()=>assert.rejects(cv('nonstandard-gamma.png','JPEG')));
await test('oversize preflight',()=>assert.throws(()=>planSize({width:20000,height:20000})));
await test('PDF single sRGB ICC detected',async()=>{let r=await inspectPDFColor(await read('pdf-tagged.pdf'));assert.equal(r.mode,'preserved');assert.equal(r.icc.length,588);assert.equal(r.sourceMatched,true)});
await test('PDF non-sRGB rejected without consent',async()=>assert.rejects(inspectPDFColor(await read('pdf-wide.pdf'))));
await test('PDF non-sRGB explicit conversion',async()=>{let r=await inspectPDFColor(await read('pdf-wide.pdf'),true);assert.equal(r.mode,'converted');assert.ok(isStandardSRGB(r.icc));assert.equal(r.sourceMatched,false)});
await test('PDF untagged assigned sRGB',async()=>{let r=await inspectPDFColor(await read('pdf-gray.pdf'));assert.equal(r.mode,'assigned');assert.ok(isStandardSRGB(r.icc))});
for(const t of ['PNG','JPEG','TIFF'])await test('Canvas sRGB ICC exact → '+t,async()=>{let r=await inspectPDFColor(await read('pdf-tagged.pdf'));let img=convertMagick(await read('untagged.png'),'PNG',t,{dpiOverride:300,pdfIcc:r.icc});assert.equal(img.metadata.iccPreserved,true);assert.equal(img.metadata.profileBytes,r.icc.length)});
console.log({ok,bad});process.exitCode=bad?1:0;
