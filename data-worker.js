import {convertData,packData} from './data-core.js?v=0188';
import {loadBloodZIP} from './blood-lab/zip/core.mjs?v=0188';
self.onmessage=async({data})=>{try{
 let count=0;const codec=(data.pack||data.type==='ZIP')?await loadBloodZIP():null;
 if(codec)codec.onNative=()=>{count++};
 const results=data.pack?packData(data.files,data.remaining,codec):['DOCX','TXT','HTML'].includes(data.type)?await (await import('./doc-core.js?v=007')).convertDocument(data):await convertData({...data,zipCodec:codec});
 if(count)for(const r of results)if(r.metadata.kind==='archive')r.metadata.note+=' · Blood DEFLATE, записей: '+count';
 self.postMessage({results},results.map(r=>r.bytes.buffer))
}catch(e){self.postMessage({error:e.message||String(e)})}};
