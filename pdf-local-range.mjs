// PDF.js requests local byte ranges from the original File/Blob; no URL,
// upload or duplicate full ArrayBuffer is required on the main thread.
export function localPDFTask(pdf,blob,options={}){
 let task=null,stopped=false,failure=null,readBytes=0,requestCount=0;
 const transport=new class extends pdf.PDFDataRangeTransport{
  constructor(){super(blob.size,new Uint8Array(0),false)}
  requestDataRange(begin,end){
   if(stopped)return;
   if(!Number.isSafeInteger(begin)||!Number.isSafeInteger(end)||begin<0||end>blob.size||begin>=end){fail(Error('Некорректный диапазон PDF'));return}
   requestCount++;
   blob.slice(begin,end).arrayBuffer().then(buffer=>{
    if(stopped)return;
    if(buffer.byteLength!==end-begin){fail(Error('Не удалось прочитать локальный PDF'));return}
    readBytes+=buffer.byteLength;this.onDataRange(begin,new Uint8Array(buffer))
   }).catch(fail)
  }
  abort(){stopped=true}
 }();
 function fail(e){if(stopped)return;failure=e;stopped=true;task?.destroy().catch(()=>{})}
 task=pdf.getDocument({...options,range:transport,rangeChunkSize:65536,disableAutoFetch:true,disableStream:true,disableRange:false});
 return {task,get failure(){return failure},get readBytes(){return readBytes},get requestCount(){return requestCount}};
}
