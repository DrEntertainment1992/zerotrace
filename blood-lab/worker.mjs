import {MAX_BYTES,synthetic,makeBlood,benchmark} from './core.mjs';
self.onmessage=async({data:{file,length}})=>{
  try{
    if(file&&file.size>MAX_BYTES)throw Error('Файл превышает 16 МиБ');
    self.postMessage({status:'Загружаем локальный модуль Blood…'});
    const t=performance.now();
    const response=await fetch('./lab.wasm?v=0172');
    if(!response.ok)throw Error('Не удалось открыть WASM');
    const e=await makeBlood(await response.arrayBuffer());
    const init=performance.now()-t;
    self.postMessage({status:'Подготавливаем данные…'});
    const bytes=file?new Uint8Array(await file.arrayBuffer()):synthetic(length);
    self.postMessage({status:'Сравниваем CRC32 (5 прогонов)…'});
    const result=benchmark(e,bytes);
    self.postMessage({result:{...result,init}});
  }catch(err){self.postMessage({error:err?.message||String(err)});}
};
