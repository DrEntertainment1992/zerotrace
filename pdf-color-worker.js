import {inspectPDFColor} from './pdf-color.js?v=013';
self.onmessage=async e=>{try{const {input,file,allowConvert}=e.data;const r=await inspectPDFColor(new Uint8Array(file?await file.arrayBuffer():input),allowConvert);self.postMessage(r,[r.icc.buffer]);}catch(error){self.postMessage({error:error?.message||String(error)});}};
