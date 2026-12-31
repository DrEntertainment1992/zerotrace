import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
test('thumbnail worker bounds decoded image, keeps source bytes, rejects unsafe types',async()=>{
 const posted=[],calls=[];globalThis.self={postMessage:r=>posted.push(r)};
 globalThis.createImageBitmap=async blob=>{calls.push(blob.type);return {width:140,height:80,close(){calls.push('closed')}}};
 globalThis.OffscreenCanvas=class{constructor(w,h){calls.push([w,h])}getContext(){return {drawImage(){calls.push('draw')}}}async convertToBlob(){return new Blob(['preview'],{type:'image/png'})}};
 try{
  await import('../merge-thumb-worker.mjs');
  const bytes=await fs.readFile(new URL('./fixtures/tagged.png',import.meta.url));const f=new File([bytes],'photo.png');
  await self.onmessage({data:{file:f,policy:{mobile:true}}});
  assert.deepEqual(calls,['image/png',[128,73],'draw','closed']);assert.equal(posted[0].blob.type,'image/png');assert.deepEqual(Buffer.from(await f.arrayBuffer()),bytes);
  const invalid=new File(['%PDF-1.7'],'notphoto.png');await self.onmessage({data:{file:invalid,policy:{mobile:true}}});assert.deepEqual(posted[1],{error:true});
  const oversized=Buffer.from(bytes);oversized.writeUInt32BE(100000,16);await self.onmessage({data:{file:new File([oversized],'large.png'),policy:{mobile:true}}});assert.deepEqual(posted[2],{error:true});assert.equal(calls.length,4);
 }finally{delete globalThis.self;delete globalThis.createImageBitmap;delete globalThis.OffscreenCanvas}
});
