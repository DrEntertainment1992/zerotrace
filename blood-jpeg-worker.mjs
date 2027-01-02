import {pilotPNGPDF,eligiblePNGPDF,makeBloodPNGPDF,pilotRasterPDF,eligibleRasterPDF} from './blood-lab/pngpdf/core.mjs?v=0202';
import {pilotJPEGPDF,eligibleJPEGPDF,makeBloodJPEGPDF} from './blood-lab/jpegpdf/core.mjs?v=0200';
import {pilotICOD,eligibleICOD,makeBloodICOD} from './blood-lab/icodecode/core.mjs?v=0199';
import {pilotICO,eligibleICO,makeBloodICO} from './blood-lab/icoencode/core.mjs?v=0198';
import {pilotPNG,eligiblePilot,loadPilotCodec} from './blood-jpeg-pilot.mjs?v=0179';
import {pilotPNGJPEG,eligiblePNGJPEG,makeBloodPNGJPEG} from './blood-lab/pngjpeg/core.mjs?v=0184';
import {pilotTIFF16,eligibleTIFF16,makeBloodTIFF16} from './blood-lab/tiff16/core.mjs?v=0189';
import {pilotPNG16,eligiblePNG16,makeBloodPNG16} from './blood-lab/png16/core.mjs?v=0185';
import {loadBloodHDR} from './blood-lab/hdr/core.mjs?v=0184';
import {pilotPNG8,eligiblePNG8,checkPNG8Input,makeBloodPNG8} from './blood-lab/png8/core.mjs?v=0185';
import {pilotStill,eligibleStill,makeBloodStill} from './blood-lab/still/core.mjs?v=0186';
import {pilotWebPEncode,eligibleWebPEncode,makeBloodWebPEncode} from './blood-lab/webpencode/core.mjs?v=0197';
import {pilotFastTIFF8,pilotFastJPEGTIFF,makeBloodFastTIFF8} from './blood-lab/fasttiff8/core.mjs?v=0195';
import {eligibleJPEGTIFF} from './blood-lab/jpegtiff/core.mjs?v=0195';
import {pilotRasterJPEG,eligibleRasterJPEG,makeBloodRasterJPEG} from './blood-lab/rasterjpeg/core.mjs?v=0190';
import {pilotRasterTIFF,eligibleRasterTIFF,makeBloodRasterTIFF} from './blood-lab/rastertiff/core.mjs?v=0194';
import {pilotStillJPEG,eligibleStillJPEG,makeBloodStillJPEG} from './blood-lab/stilljpeg/core.mjs?v=0192';
import {pilotVP8,checkVP8,makeBloodVP8} from './blood-lab/vp8png/core.mjs?v=0191';
import {prepareHDRRasterAuto,describeHDRRaster} from './hdr-convert.mjs?v=0184';
// Only one resident codec per worker. The worker is destroyed after the
// conversion queue, or immediately after a failed job or cancellation.
let resident=null;
async function getCodec(kind){
 if(resident?.kind===kind)return resident.codec;
 resident=null;
 let codec;if(kind==='hdr')codec=await loadBloodHDR();else if(kind==='pngjpeg'){const response=await fetch(new URL('./blood-lab/pngjpeg/pngjpeg.wasm?v=0180',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodPNGJPEG(await response.arrayBuffer());}else if(kind==='tiff16'){const response=await fetch(new URL('./blood-lab/tiff16/tiff16.wasm?v=0182',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodTIFF16(await response.arrayBuffer());}else if(kind==='png16'){const response=await fetch(new URL('./blood-lab/png16/png16.wasm?v=0183',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodPNG16(await response.arrayBuffer());}else if(kind==='png8'){const response=await fetch(new URL('./blood-lab/png8/png8.wasm?v=0185',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodPNG8(await response.arrayBuffer());}else if(kind==='still'){const response=await fetch(new URL('./blood-lab/still/still.wasm?v=0186',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodStill(await response.arrayBuffer());}else if(kind==='rastertiff'){const response=await fetch(new URL('./blood-lab/rastertiff/rastertiff.wasm?v=0194',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodRasterTIFF(await response.arrayBuffer());}else if(kind==='stilljpeg'){const response=await fetch(new URL('./blood-lab/stilljpeg/stilljpeg.wasm?v=0192',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodStillJPEG(await response.arrayBuffer());}else if(kind==='vp8png'){const response=await fetch(new URL('./blood-lab/vp8png/vp8png.wasm?v=0191',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodVP8(await response.arrayBuffer());}else if(kind==='rasterjpeg'){const response=await fetch(new URL('./blood-lab/rasterjpeg/rasterjpeg.wasm?v=0190',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodRasterJPEG(await response.arrayBuffer());}else if(kind==='webpencode'){const response=await fetch(new URL('./blood-lab/webpencode/webpencode.wasm?v=0197',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodWebPEncode(await response.arrayBuffer());}else if(kind==='icoencode'){const response=await fetch(new URL('./blood-lab/icoencode/icoencode.wasm?v=0198',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodICO(await response.arrayBuffer());}else if(kind==='icodecode'){const response=await fetch(new URL('./blood-lab/icodecode/icodecode.wasm?v=0199',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodICOD(await response.arrayBuffer());}else if(kind==='jpegpdf'){const response=await fetch(new URL('./blood-lab/jpegpdf/jpegpdf.wasm?v=0200',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodJPEGPDF(await response.arrayBuffer());}else if(kind==='pngpdf'){const response=await fetch(new URL('./blood-lab/pngpdf/pngpdf.wasm?v=0202',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodPNGPDF(await response.arrayBuffer());}else if(kind==='fasttiff8'){const response=await fetch(new URL('./blood-lab/fasttiff8/fasttiff8.wasm?v=0195',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!response.ok)throw Error('Локальный WASM недоступен');codec=await makeBloodFastTIFF8(await response.arrayBuffer());}else codec=await loadPilotCodec(kind);
 resident={kind,codec};return codec;
}
self.onmessage=async({data:{file,type='JPEG',target='PNG',options,policy}})=>{
 try{
  const png=eligiblePNGJPEG(file,type,target,options,policy),tiff=eligibleTIFF16(file,type,target,options,policy);const png16=eligiblePNG16(file,type,target,options,policy);const png8=eligiblePNG8(file,type,target,options,policy);const still=eligibleStill(file,type,target,options,policy);const jpegTIFF=eligibleJPEGTIFF(file,type,target,options,policy);const rasterJPEG=eligibleRasterJPEG(file,type,target,options,policy);const stillJPEG=eligibleStillJPEG(file,type,target,options,policy);const rasterTIFF=eligibleRasterTIFF(file,type,target,options,policy);const webpEncode=eligibleWebPEncode(file,type,target,options,policy);const ico=eligibleICO(file,type,target,options,policy);const icoDecode=eligibleICOD(file,type,target,options,policy);const jpegPDF=eligibleJPEGPDF(file,type,target,options,policy);const pngPDF=eligiblePNGPDF(file,type,target,options,policy);const rasterPDF=eligibleRasterPDF(file,type,target,options,policy);if(!rasterPDF&&!pngPDF&&!jpegPDF&&!icoDecode&&!ico&&!webpEncode&&!rasterTIFF&&!stillJPEG&&!rasterJPEG&&!jpegTIFF&&!still&&!png8&&!png16&&!png&&!tiff&&!eligiblePilot(file,type,target,options,policy))throw Error('Не подходит для быстрого пути');
  const bytes=new Uint8Array(await file.arrayBuffer());
  let parsed8=null;if(png8){try{parsed8=checkPNG8Input(bytes,type,policy,options)}catch(error){if(type==='BMP')throw error}}
  const report=progress=>self.postMessage({progress});
  let vp8=null;if(still&&type==='WebP')try{vp8=checkVP8(bytes,policy,options)}catch{}
  let resultTIFF=null;
  if(tiff){
   if(bytes[24]===8)resultTIFF=await pilotFastTIFF8(bytes,policy,options,getCodec,report);
   else if(bytes[24]===16){try{resultTIFF=await pilotTIFF16(bytes,policy,options,getCodec,report)}catch(error){
    if(options.allowHDRRaster!==true)throw error;
    report('Подготовка совместимой 8-битной копии');
    const prep=await prepareHDRRasterAuto(bytes,'TIFF',{allowLoss:true,mobile:!!policy.mobile,policy,options,init:getCodec});
    const result=await pilotFastTIFF8(prep.bytes,policy,options,getCodec,report);
    resultTIFF=describeHDRRaster(result,prep);resultTIFF.metadata.note='Blood: кодирование TIFF из подготовленного 8-битного PNG. '+resultTIFF.metadata.note;
   }}else throw Error('Разрядность PNG не проверена');
  }
  const r=resultTIFF|| (rasterPDF?await pilotRasterPDF(bytes,type,policy,options,getCodec,report):pngPDF?await pilotPNGPDF(bytes,policy,options,getCodec,report):jpegPDF?await pilotJPEGPDF(bytes,policy,options,getCodec,report):icoDecode?await pilotICOD(bytes,target,policy,options,getCodec,report):ico?await pilotICO(bytes,type,policy,options,getCodec,report):webpEncode?await pilotWebPEncode(bytes,type,policy,options,getCodec,report):rasterTIFF?await pilotRasterTIFF(bytes,type,policy,options,getCodec,report):stillJPEG?await pilotStillJPEG(bytes,type,policy,options,getCodec,report):vp8?await pilotVP8(bytes,policy,options,getCodec,report,vp8):rasterJPEG?await pilotRasterJPEG(bytes,type,policy,options,getCodec,report):jpegTIFF?await pilotFastJPEGTIFF(bytes,policy,options,getCodec,report):still?await pilotStill(bytes,type,policy,options,getCodec,report):parsed8?await pilotPNG8(bytes,type,policy,options,getCodec,report,parsed8):await (png16?pilotPNG16:png?pilotPNGJPEG:pilotPNG)(bytes,policy,options,getCodec,report));
  self.postMessage({result:r},[r.bytes.buffer]);
 }catch(e){self.postMessage({fallback:true})}
};
