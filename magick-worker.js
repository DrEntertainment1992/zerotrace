import {initMagick,convertMagick} from './magick-core.js?v=005';
import {export16PDF} from './png-depth.mjs?v=0152';
import {loadWasm} from './wasm-loader.js';
self.onmessage=async e=>{
 const {input,type,target,options,policy}=e.data;
 try{
  const src=new Uint8Array(input);if(type==='PNG'&&target==='PDF'&&src[24]===16){const r=await export16PDF(src,!!policy.mobile,{preserveHDR:true,remaining:options?.remaining});self.postMessage(r,[r.bytes.buffer]);return}
  await initMagick(await loadWasm(),policy);
  const r=convertMagick(new Uint8Array(input),type,target,options,policy);
  self.postMessage(r,[r.bytes.buffer]);
 }catch(error){self.postMessage({error:error?.message||String(error)})}
};
