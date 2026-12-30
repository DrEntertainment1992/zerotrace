import {initMagick,convertMagick} from './magick-core.js?v=005';
import {loadWasm} from './wasm-loader.js';
self.onmessage=async e=>{
 const {input,type,target,options,policy}=e.data;
 try{
  await initMagick(await loadWasm(),policy);
  const r=convertMagick(new Uint8Array(input),type,target,options,policy);
  self.postMessage(r,[r.bytes.buffer]);
 }catch(error){self.postMessage({error:error?.message||String(error)})}
};
