import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {MAX_BYTES,makeBlood,benchmark,indexedCRC,slicedCRC,synthetic} from '../blood-lab/core.mjs';
const binary=await fs.readFile(new URL('../blood-lab/lab.wasm',import.meta.url));
test('Blood-produced WASM matches standard CRC32 vectors and the ZIP engine',async()=>{
  const e=await makeBlood(binary);
  for(const [bytes,crc] of [
    [new Uint8Array(0),'00000000'],
    [new TextEncoder().encode('123456789'),'CBF43926'],
    [synthetic(1048576),null]
  ]){
    const r=benchmark(e,bytes);
    assert.equal(r.crc,crc||indexedCRC(bytes).toString(16).padStart(8,'0').toUpperCase());
    assert.equal(r.size,bytes.length);
  }
});
test('Blood Lab rejects modified module and oversize inputs',async()=>{
  const corrupt=Buffer.from(binary);corrupt[10]^=1;
  await assert.rejects(makeBlood(corrupt),/Контрольная сумма/);
  assert.throws(()=>synthetic(MAX_BYTES+1),/Размер|размер/);
  const e=await makeBlood(binary);
  assert.throws(()=>benchmark(e,new Uint8Array(MAX_BYTES+1)),/16 МиБ/);
});

test('slicing-by-8 handles every trailing byte count, unaligned data and large inputs',async()=>{
  const e=await makeBlood(binary);
  for(let n=0;n<40;n++){
    const bytes=synthetic(n+1).subarray(1);
    assert.equal(slicedCRC(bytes),indexedCRC(bytes));
    const r=benchmark(e,bytes);
    assert.equal(r.crc,indexedCRC(bytes).toString(16).padStart(8,'0').toUpperCase());
  }
  const bytes=synthetic(16*1024*1024);
  const r=benchmark(e,bytes);
  assert.equal(r.crc,indexedCRC(bytes).toString(16).padStart(8,'0').toUpperCase());
});
