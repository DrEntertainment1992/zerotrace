// SPDX-License-Identifier: GPL-3.0-only
import {decode,validateInput} from './decode.mjs?v=01213';
import {isDwgSizeAllowed} from './limits.mjs?v=01212';
import {dominantBounds} from './focus.mjs?v=01214';
import {detectFrames} from './frames.mjs?v=0123';
const expected='85757a52490d1eefe42bded54a0d3626ee75dbf6f7339a82bb3b0a54e72292f5';
self.onmessage=async({data:{file}})=>{
 try{
  if(!file||!isDwgSizeAllowed(file.size))throw Error('Превышен установленный размер DWG');
  const bytes=new Uint8Array(await file.arrayBuffer());validateInput(bytes);
  self.postMessage({status:'Загружаем локальный CAD-движок…'});
  const response=await fetch(new URL('./vendor/libredwg-limited.wasm.gz',import.meta.url),{credentials:'omit'});
  if(!response.ok||!response.body)throw Error('Не удалось загрузить CAD-движок');
  const reader=response.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const wasm=new Uint8Array(7885332);let pos=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(pos+value.length>wasm.length)throw Error('Неверный размер CAD-движка');wasm.set(value,pos);pos+=value.length}}finally{reader.releaseLock()}
  if(pos!==wasm.length)throw Error('Неполный CAD-движок');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',wasm)),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==expected)throw Error('Проверка CAD-движка не пройдена');
  self.postMessage({status:'Читаем геометрию DWG…'});
  const start=performance.now(),data=await decode(bytes,wasm);
  const focus=dominantBounds(data),frames=detectFrames(data.groups,data.bounds);
  self.postMessage({data:{...data,frames,focus,ms:Math.round(performance.now()-start)}},[...data.groups,...data.templates.flatMap(t=>t.groups),...data.layouts.flatMap(t=>t.groups)].map(g=>g.data.buffer));
 }catch(e){self.postMessage({error:e?.message??'Ошибка DWG'})}
};
