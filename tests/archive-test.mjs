import assert from 'node:assert/strict';
import {test} from 'node:test';
import {zipSync} from '../vendor/fflate/fflate.mjs';
import {openZip,unpackZip} from '../zip-core.js?v=0221';
import {browseZip,previewOf} from '../archive-core.js';
import {readFileSync} from 'node:fs';
const enc=s=>new TextEncoder().encode(s);
const dec=b=>new TextDecoder().decode(b);
test('catalog retains explicit and implicit folders, Cyrillic and original bytes',()=>{
 const raw=zipSync({'Фото/':new Uint8Array(),'Фото/отчёт.txt':enc('Привет'),'misc/deep/file.bin':Uint8Array.of(0,255,42),'empty/':new Uint8Array()});
 const a=browseZip(raw);assert.equal(a.entries.length,6);
 assert.ok(a.entries.find(x=>x.path==='empty'&&x.directory));
 assert.ok(a.entries.find(x=>x.path==='misc/deep'&&x.directory));
 assert.equal(dec(a.extract(a.entries.find(x=>x.path==='Фото/отчёт.txt').index)),'Привет');
 assert.deepEqual(a.extract(a.entries.find(x=>x.path==='misc/deep/file.bin').index),Uint8Array.of(0,255,42));
});
test('listing is lazy; corrupt bytes rejected only on selected extraction',()=>{
 const z=zipSync({'a':enc('abc'),'b':enc('xyz')},{level:0});z[31]^=1;
 const a=openZip(z);assert.equal(a.entries.length,2);
 assert.equal(dec(a.extract(1)),'xyz');
 assert.throws(()=>a.extract(0),/CRC32/);
 assert.throws(()=>unpackZip(z),/CRC32/);
});
test('folder/file name conflict rejected',()=>assert.throws(()=>browseZip(zipSync({'a':enc('file'),'a/b':enc('nested')})),/конфликт/));
test('file traversal remains blocked',()=>assert.throws(()=>browseZip(zipSync({'../bad':enc('x')})),/путь/));
test('empty archived file is preserved',()=>{const a=browseZip(zipSync({'a.txt':new Uint8Array()}));assert.equal(a.extract(0).length,0)});
test('metadata limit blocks excessive expansion on listing',()=>assert.throws(()=>openZip(zipSync({'a':new Uint8Array(4096)}),{limit:1024}),/объём/));
test('HTML and SVG never render as active document',()=>{for(const n of ['a.html','x.svg','evil.js']){const p=previewOf(enc('<script>alert(1)</script>'),n);assert.equal(p.kind,'text');assert.equal(p.content,'<script>alert(1)</script>')}});
test('JPEG/PNG preview is signature checked and bounded; binary not rendered',()=>{
 for(const n of ['tagged.jpg','tagged.png']){const p=previewOf(readFileSync(new URL('./fixtures/'+n,import.meta.url)),n);assert.equal(p.kind,'image');assert.ok(p.width>0)}
 assert.equal(previewOf(Uint8Array.of(1,2,255),'a.png').kind,'none');
 assert.equal(previewOf(new Uint8Array(300000).fill(65),'a.txt').kind,'none');
});
test('ZIP archive listing handles empty archive',()=>assert.deepEqual(browseZip(zipSync({})).entries,[]));
