// Lightweight cancellable worker; do not load document/table/ZIP workers on
// PDF text conversion. The full reference remains in the caller if needed.
import {loadBloodPDFText} from './blood-lab/pdftext/core.mjs?v=0224';
import {verifyStrictPDF} from './blood-lab/pdftext/strict.mjs?v=0224';
self.onmessage=async({data})=>{
 try{
  const c=await loadBloodPDFText();if(!c){self.postMessage({results:null});return}
  const input=new Uint8Array(data.input),pages=c.read(input);let strict=false;
  try{await verifyStrictPDF(input,pages);strict=true}catch{}
  self.postMessage({results:{pages,strict}});
 }catch(e){self.postMessage({error:e.message||String(e)})}
};
