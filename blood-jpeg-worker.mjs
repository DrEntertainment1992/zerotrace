import {pilotPNG,eligiblePilot,loadPilotCodec} from './blood-jpeg-pilot.mjs?v=0179';
// Only one resident codec per worker. The worker is destroyed after the
// conversion queue, or immediately after a failed job or cancellation.
let resident=null;
async function getCodec(kind){
 if(resident?.kind===kind)return resident.codec;
 resident=null;
 const codec=await loadPilotCodec(kind);
 resident={kind,codec};return codec;
}
self.onmessage=async({data:{file,options,policy}})=>{
 try{
  if(!eligiblePilot(file,'JPEG','PNG',options,policy))throw Error('Не подходит для быстрого пути');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const r=await pilotPNG(bytes,policy,options,getCodec,progress=>self.postMessage({progress}));
  self.postMessage({result:r},[r.bytes.buffer]);
 }catch(e){self.postMessage({fallback:true})}
};
