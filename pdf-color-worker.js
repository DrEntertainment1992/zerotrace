import {inspectPDFColor} from './pdf-color.js?v=013';
self.onmessage=async e=>{try{const {input,allowConvert}=e.data;const r=await inspectPDFColor(new Uint8Array(input),allowConvert);self.postMessage(r,[r.icc.buffer]);}catch(error){self.postMessage({error:error?.message||String(error)});}};
