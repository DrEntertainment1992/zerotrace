import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {deflateRawSync,inflateRawSync,constants} from 'node:zlib';
import {makeBloodZIP} from '../blood-lab/zip/core.mjs';
import {packZip,openZip,unpackZip,crc32} from '../zip-core.js?v=0220';
import {zipSync} from '../vendor/fflate/fflate.mjs';
import {browseZip,previewOf} from '../archive-core.js';
import {convertData,packData} from '../data-core.js';
const source=readFileSync(new URL('../blood-lab/zip/zip.wasm',import.meta.url));
const codec=await makeBloodZIP(source);
const enc=s=>new TextEncoder().encode(s),text=enc('Привет мир! ZIP зашифрован не должен быть.\n'.repeat(5000));
const rng=n=>{let s=12345678;return Uint8Array.from({length:n},()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return s&255})};
const fixture=readFileSync(new URL('./fixtures/tagged.jpg',import.meta.url));
for(const [name,bytes] of [['unicode text',text],['random',rng(200000)],['jpeg',new Uint8Array(fixture)],['uniform',new Uint8Array(1024*1024)]])test('Blood raw encode/decode interop '+name,()=>{
 const raw=codec.compress(bytes);assert.deepEqual(new Uint8Array(inflateRawSync(raw)),bytes);
 for(const level of [0,1,6,9])assert.deepEqual(codec.decompress(deflateRawSync(bytes,{level}),bytes.length),bytes);
});
test('fixed Huffman and zero size decoder',()=>{
 assert.deepEqual(codec.decompress(deflateRawSync(text,{strategy:constants.Z_FIXED}),text.length),text);
 assert.deepEqual(codec.decompress(deflateRawSync(new Uint8Array()),0),new Uint8Array());
});
test('raw decoder refuses truncated, appended, and wrong declared size',()=>{
 const raw=deflateRawSync(text);assert.throws(()=>codec.decompress(raw.subarray(0,-1),text.length));assert.throws(()=>codec.decompress(raw,text.length-1));
 assert.throws(()=>codec.decompress(raw,text.length+1));assert.throws(()=>codec.decompress(Uint8Array.from([...raw,1,2]),text.length));
});
test('corrupted module rejected, no network/host imports',async()=>{const bad=Uint8Array.from(source);bad[30]^=1;await assert.rejects(makeBloodZIP(bad),/контрольная сумма/);assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(source)).length,0)});
test('mixed ZIP, names, empty file, incompressible store and exact contents',()=>{
 let count=0;codec.onNative=()=>count++;
 const files=[{name:'Фото/текст.txt',bytes:text},{name:'random.bin',bytes:rng(100000)},{name:'empty.txt',bytes:new Uint8Array()}],z=packZip(files,codec);
 assert.ok(count>=1);const a=openZip(z);assert.equal(a.entries[1].compressed,files[1].bytes.length);
 assert.deepEqual(unpackZip(z),files);assert.deepEqual(unpackZip(z,{codec}),files);
 assert.ok(count>=2);delete codec.onNative;
});
test('fallback for over-pilot inputs and invalid native result',()=>{
 const big=new Uint8Array(8*1024*1024+1);assert.equal(codec.compress(big),null);
 assert.equal(codec.decompress(Uint8Array.of(1),big.length),null);
 const files=[{name:'large.bin',bytes:big}];assert.deepEqual(unpackZip(packZip(files,codec)),files);
 const fake={compress:()=>Uint8Array.of(1),decompress:()=>Uint8Array.of(1)};
 const small=[{name:'a.txt',bytes:text}];assert.deepEqual(unpackZip(packZip(small,fake),{codec:fake}),small);
});
test('parser rejects path traversal, duplicate, declared expansion, and forged size before/after native',()=>{
 assert.throws(()=>packZip([{name:'../bad',bytes:text}],codec),/путь/);
 assert.throws(()=>packZip([{name:'a',bytes:text},{name:'a',bytes:text}],codec),/имена/);
 assert.throws(()=>openZip(zipSync({'../bad':text}),{codec}),/путь/);
 const z=packZip([{name:'a',bytes:text}]);assert.throws(()=>openZip(z,{limit:1024,codec}),/объём/);
 const d=new DataView(z.buffer,z.byteOffset,z.byteLength),off=d.getUint32(z.length-6,true);d.setUint32(22,16,true);d.setUint32(off+24,16,true);assert.throws(()=>unpackZip(z,{codec}),/размер после/);
});
test('native result must match CRC; corruption never exported',()=>{
 const z=packZip([{name:'a',bytes:text}]);const d=new DataView(z.buffer,z.byteOffset,z.byteLength),off=d.getUint32(z.length-6,true);d.setUint32(14,123,true);d.setUint32(off+16,123,true);
 assert.throws(()=>openZip(z,{codec}).extract(0),/CRC32/);
});
test('actual converter pack/extract and lazy archive preview',async()=>{
 const [z]=packData([{name:'текст.txt',input:text}],undefined,codec);
 const [r]=await convertData({input:z.bytes,type:'ZIP',target:'Извлечь',name:z.name,zipCodec:codec});
 assert.deepEqual(r.bytes,text);
 const a=browseZip(z.bytes,codec);assert.deepEqual(a.extract(a.entries[0].index),text);
 assert.equal(previewOf(enc('<script>x</script>'),'example.html').kind,'text');
});

test('optimized CRC32 matches independent bitwise reference at every tail and offset',()=>{
 const ref=bytes=>{let c=0xffffffff;for(const x of bytes){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0};
 assert.equal(crc32(enc('123456789')),0xcbf43926);
 const source=rng(65560);
 for(let offset=0;offset<8;offset++)for(let n=0;n<40;n++){const a=source.subarray(offset,offset+n);assert.equal(crc32(a),ref(a))}
 for(let n=65536;n<65544;n++){const a=source.subarray(3,3+n);assert.equal(crc32(a),ref(a))}
});
