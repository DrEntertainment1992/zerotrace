import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {packResultZIP,archiveNames} from '../result-zip.mjs';
import {openZip} from '../zip-core.js?v=0223';
import {unzipSync} from '../vendor/fflate/fflate.mjs';
const get=path=>fs.readFile(new URL(path,import.meta.url));
test('ZIP contains ready converted images byte-for-byte, not re-encoded copies',async()=>{
 const png=await get('./fixtures/tagged.png'),jpg=await get('./fixtures/tagged.jpg');
 const r=await packResultZIP([{name:'Фото.png',blob:new Blob([png])},{name:'Фото.jpg',blob:new Blob([jpg])}]);
 assert.equal(r.name,'ZeroTrace-results.zip');assert.equal(r.blob.type,'application/zip');
 const bytes=new Uint8Array(await r.blob.arrayBuffer()),z=openZip(bytes),other=unzipSync(bytes);
 assert.deepEqual(z.entries.map(e=>e.name),['Фото.png','Фото.jpg']);
 assert.deepEqual(Buffer.from(z.extract(0)),png);assert.deepEqual(Buffer.from(z.extract(1)),jpg);
 assert.deepEqual(Buffer.from(other['Фото.png']),png);assert.deepEqual(Buffer.from(other['Фото.jpg']),jpg);
 assert.equal(z.entries[0].compressed,png.length);assert.equal(z.entries[1].compressed,jpg.length);
});
test('case-insensitive repeated names, paths, reserved names and long Unicode stay safe',async()=>{
 const names=['foo.jpg','FOO.JPG','foo (2).jpg','../../фото.png','..\\CON.jpg','...','🦊'.repeat(100)+'.png'];
 const files=names.map((name,i)=>({name,blob:new Blob([Uint8Array.of(i)])})),result=await packResultZIP(files),z=openZip(new Uint8Array(await result.blob.arrayBuffer()));
 assert.equal(z.entries.length,names.length);
 assert.deepEqual(z.entries.map(e=>e.name).slice(0,6),['foo.jpg','FOO (2).JPG','foo (2) (2).jpg','фото.png','_CON.jpg','file']);
 assert(z.entries[6].name.endsWith('.png'));assert(new TextEncoder().encode(z.entries[6].name).length<=180);
 for(let i=0;i<names.length;i++)assert.deepEqual(z.extract(i),Uint8Array.of(i));
});
test('empty result preserved and CRC handles slices across multiple megabytes',async()=>{
 const data=Uint8Array.from({length:3*1048576+113},(_,i)=>(i*31+17)&255),progress=[];
 const r=await packResultZIP([{name:'large.bin',blob:new Blob([data])},{name:'empty.txt',blob:new Blob([])}],{onProgress:p=>progress.push(p.bytes)});
 const z=openZip(new Uint8Array(await r.blob.arrayBuffer()));assert.deepEqual(z.extract(0),data);assert.equal(z.extract(1).length,0);
 assert(progress.length>=4);assert(progress.every((v,i)=>!i||v>=progress[i-1]));assert.equal(progress.at(-1),data.length);
});
test('no nested ZIP for a single result; oversized archive refuses before reading',async()=>{
 await assert.rejects(packResultZIP([{name:'one.zip',blob:new Blob(['zip'])}]),/от 2/);
 await assert.rejects(packResultZIP([{name:'a',blob:new Blob(['abc'])},{name:'b',blob:new Blob(['def'])}],{maxBytes:5}),/лимит/);
});
test('aborted background bundle never returns an archive',async()=>{
 const c=new AbortController(),b=new Blob([new Uint8Array(2*1048576)]);
 await assert.rejects(packResultZIP([{name:'a',blob:b},{name:'b',blob:b}],{signal:c.signal,onProgress:()=>c.abort()}),{name:'AbortError'});
});
test('result archive can contain 100 MiB without the older input ZIP 60 MiB restriction',async()=>{
 const a=new Blob([new Uint8Array(50*1048576)]),b=new Blob([new Uint8Array(50*1048576)]);
 const r=await packResultZIP([{name:'a.bin',blob:a},{name:'b.bin',blob:b}]);
 assert(r.blob.size>100*1048576&&r.blob.size<100*1048576+1000);
 // Read only central-directory tail, never copy the full blob.
 const tail=new DataView(await r.blob.slice(-22).arrayBuffer());
 assert.equal(tail.getUint32(0,true),0x06054b50);assert.equal(tail.getUint16(10,true),2);
});
