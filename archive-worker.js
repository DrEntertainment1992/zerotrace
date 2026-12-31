import {browseZip,previewOf} from './archive-core.js?v=010';
let archive=null;
self.onmessage=async({data:m})=>{
 try{
  if(m.action==='open'){
   archive=null;
   const next=browseZip(new Uint8Array(await m.file.arrayBuffer()));
   archive=next;
   self.postMessage({id:m.id,entries:archive.entries});
  }else if(m.action==='read'){
   if(!archive)throw Error('Сначала откройте архив');
   const bytes=archive.extract(m.index);
   const preview=previewOf(bytes,m.name);
   self.postMessage({id:m.id,bytes,preview},[bytes.buffer]);
  }
 }catch(e){self.postMessage({id:m.id,error:e.message||'Ошибка чтения ZIP'})}
};
