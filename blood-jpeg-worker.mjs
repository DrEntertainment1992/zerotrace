import {pilotPNG,eligiblePilot} from './blood-jpeg-pilot.mjs?v=0177';
self.onmessage=async({data:{file,options,policy}})=>{
 try{
  if(!eligiblePilot(file,'JPEG','PNG',options,policy))throw Error('Не подходит для быстрого пути');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const r=await pilotPNG(bytes,policy,options,undefined,progress=>self.postMessage({progress}));
  self.postMessage({result:r},[r.bytes.buffer]);
 }catch(e){self.postMessage({fallback:true})}
};
