import {convertData,packData} from './data-core.js?v=006';
self.onmessage=async({data})=>{try{const results=data.pack?packData(data.files,data.remaining):await convertData(data);self.postMessage({results},results.map(r=>r.bytes.buffer))}catch(e){self.postMessage({error:e.message||String(e)})}};
