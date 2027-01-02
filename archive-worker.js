import {browseZip,previewOf} from './archive-core.js?v=0188';
import {loadBloodZIP} from './blood-lab/zip/core.mjs?v=0188';
let archive=null,codecPromise=null,codec=null,used=false;
const bridge={decompress:(...args)=>codec?.decompress(...args),onNative:()=>{used=true}};

self.onmessage=async({data:m})=>{
 try{
  if(m.action==='open'){
   archive=null;
   const next=browseZip(new Uint8Array(await m.file.arrayBuffer()),bridge);
   archive=next;
   self.postMessage({id:m.id,entries:archive.entries});
  }else if(m.action==='read'){
   if(!archive)throw Error('Сначала откройте архив');
   codecPromise??=loadBloodZIP();codec=await codecPromise;used=false;
   const bytes=archive.extract(m.index);
   const preview=previewOf(bytes,m.name);
   self.postMessage({id:m.id,bytes,preview,engine:used?'blood':'standard'},[bytes.buffer]);
  }
 }catch(e){self.postMessage({id:m.id,error:e.message||'Ошибка чтения ZIP'})}
};
