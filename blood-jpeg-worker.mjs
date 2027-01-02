import {pilotPNG,eligiblePilot,loadPilotCodec} from './blood-jpeg-pilot.mjs?v=0179';
import {pilotPNGJPEG,eligiblePNGJPEG,makeBloodPNGJPEG} from './blood-lab/pngjpeg/core.mjs?v=0180';
import {pilotTIFF16,eligibleTIFF16,makeBloodTIFF16} from './blood-lab/tiff16/core.mjs?v=0182';
// Only one resident codec per worker. The worker is destroyed after the
// conversion queue, or immediately after a failed job or cancellation.
let resident=null;
async function getCodec(kind){
 if(resident?.kind===kind)return resident.codec;
 resident=null;
 let codec;if(kind==='pngjpeg'){const response=await fetch(new URL('./blood-lab/pngjpeg/pngjpeg.wasm?v=0180',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodPNGJPEG(await response.arrayBuffer());}else if(kind==='tiff16'){const response=await fetch(new URL('./blood-lab/tiff16/tiff16.wasm?v=0182',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodTIFF16(await response.arrayBuffer());}else codec=await loadPilotCodec(kind);
 resident={kind,codec};return codec;
}
self.onmessage=async({data:{file,type='JPEG',target='PNG',options,policy}})=>{
 try{
  const png=eligiblePNGJPEG(file,type,target,options,policy),tiff=eligibleTIFF16(file,type,target,options,policy);if(!png&&!tiff&&!eligiblePilot(file,type,target,options,policy))throw Error('Не подходит для быстрого пути');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(tiff&&bytes[24]!==16)throw Error('TIFF16: требуется 16-битный PNG');
  const r=await (tiff?pilotTIFF16:png?pilotPNGJPEG:pilotPNG)(bytes,policy,options,getCodec,progress=>self.postMessage({progress}));
  self.postMessage({result:r},[r.bytes.buffer]);
 }catch(e){self.postMessage({fallback:true})}
};
