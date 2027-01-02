import {convertData,packData} from './data-core.js?v=0225';
import {loadBloodCSV} from './blood-lab/csv/core.mjs?v=0225';
import {loadBloodXLSX} from './blood-lab/xlsx/core.mjs?v=0225';
import {loadBloodZIP} from './blood-lab/zip/core.mjs?v=0188';
self.onmessage=async({data})=>{try{
 if(data.pdfTextPilot){
  const c=await (await import('./blood-lab/pdftext/core.mjs?v=0225')).loadBloodPDFText();
  self.postMessage({results:c?c.read(new Uint8Array(data.input)):null});return;
 }
 let count=0;const codec=(data.pack||data.type==='ZIP')?await loadBloodZIP():null;
 if(codec)codec.onNative=()=>{count++};
 const csvCodec=(['CSV','TSV'].includes(data.type)||['CSV','TSV'].includes(data.target)&&['JSON','XLSX'].includes(data.type))&&data.input?.byteLength>=32768?loadBloodCSV:null;
 const xlsxCodec=data.target==='XLSX'&&['CSV','TSV','JSON'].includes(data.type)&&data.input?.byteLength>=32768?loadBloodXLSX:null;
 const xlsxReader=data.type==='XLSX'&&data.input?.byteLength>=32768?loadBloodXLSX:null;
 const jsonReader=data.type==='JSON'&&['CSV','TSV','XLSX'].includes(data.target)&&data.input?.byteLength>=32768?async()=> (await import('./blood-lab/json/core.mjs?v=0225')).loadBloodJSON():null;
 let results=null;
 if(!data.pack&&(data.type==='DOCX'&&['TXT','HTML'].includes(data.target)||data.type==='TXT'&&data.target==='HTML')&&data.input?.byteLength>=32768){
  try{const docx=await (await import('./blood-lab/docx/core.mjs?v=0225')).loadBloodDOCX();if(docx)results=docx.convert(data)}catch{}
 }
 const htmlReader=data.type==='HTML'&&['TXT','DOCX'].includes(data.target)&&data.input?.byteLength>=32768?async()=> (await import('./blood-lab/html/core.mjs?v=0225')).loadBloodHTML():null;
 const docxWriter=data.target==='DOCX'&&['TXT','HTML'].includes(data.type)&&data.input?.byteLength>=32768?async()=> (await import('./blood-lab/docx/writer.mjs?v=0225')).loadBloodDOCXWriter():null;
 if(!results)results=data.pack?packData(data.files,data.remaining,codec):['DOCX','TXT','HTML'].includes(data.type)?await (await import('./doc-core.js?v=0225')).convertDocument({...data,docxWriter,htmlReader}):await convertData({...data,zipCodec:codec,csvCodec,xlsxCodec,xlsxReader,jsonReader});
 if(count)for(const r of results)if(r.metadata.kind==='archive')r.metadata.note+=' · Blood DEFLATE, записей: '+count;
 self.postMessage({results},results.map(r=>r.bytes.buffer))
}catch(e){self.postMessage({error:e.message||String(e)})}};
