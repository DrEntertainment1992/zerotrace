import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {photoHeader,describePhotoError} from '../photo-diagnostic.mjs';
test('HDR diagnostics identify source without including file name or pixels',async()=>{
 const raw=await fs.readFile(new URL('./fixtures/hdr10.heic',import.meta.url));
 const h=photoHeader(raw,'HEIC'),s=describePhotoError(h,raw.length,true,'HEIF содержит карту усиления HDR');
 assert.deepEqual(h,{type:'HEIC',width:234,height:506,bits:[10,10,10]});
 assert.match(s,/234 × 506/);assert.match(s,/10\/10\/10 бит/);assert.match(s,/мобильный/);assert.match(s,/карту усиления HDR/);assert.doesNotMatch(s,/hdr10.heic/);
});
test('diagnostic handles unknown headers and bounded error strings',()=>{
 const h=photoHeader(new Uint8Array(4),'HEIC');assert.deepEqual(h,{type:'HEIC'});assert.match(describePhotoError(h,4,false,'x'.repeat(10000)),/настольный/);assert.ok(describePhotoError(h,4,false,'x'.repeat(10000)).length<800)
});
