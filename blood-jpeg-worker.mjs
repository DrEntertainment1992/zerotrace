import {pilotPNG,eligiblePilot,loadPilotCodec} from './blood-jpeg-pilot.mjs?v=0179';
import {pilotPNGJPEG,eligiblePNGJPEG,makeBloodPNGJPEG} from './blood-lab/pngjpeg/core.mjs?v=0180';
// Only one resident codec per worker. The worker is destroyed after the
// conversion queue, or immediately after a failed job or cancellation.
let resident=null;
async function getCodec(kind){
 if(resident?.kind===kind)return resident.codec;
 resident=null;
 let codec;if(kind==='pngjpeg'){const response=await fetch(new URL('./blood-lab/pngjpeg/pngjpeg.wasm?v=0180',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodPNGJPEG(await response.arrayBuffer());}else codec=await loadPilotCodec(kind);
 resident={kind,codec};return codec;
}
self.onmessage=async({data:{file,type='JPEG',target='PNG',options,policy}})=>{
 try{
  const png=eligiblePNGJPEG(file,type,target,options,policy);if(!png&&!eligiblePilot(file,type,target,options,policy))throw Error('Не подходит для быстрого пути');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const r=await (png?pilotPNGJPEG:pilotPNG)(bytes,policy,options,getCodec,progress=>self.postMessage({progress}));
  self.postMessage({result:r},[r.bytes.buffer]);
 }catch(e){self.postMessage({fallback:true})}
};
