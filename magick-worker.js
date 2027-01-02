import {imageInfo,planSize} from './formats.js';
import {checkConverterSize} from './converter-limits.mjs?v=017';
import {initMagick,convertMagick} from './magick-core.js?v=0178';
import {export16PDF} from './png-depth.mjs?v=0152';
import {loadWasm} from './wasm-loader.js';
self.onmessage=async e=>{
 const {input,file,type,target,options,policy}=e.data;
 try{
  checkConverterSize(file?.size??input?.byteLength,type,policy);
  const src=new Uint8Array(file?await file.arrayBuffer():input),info=imageInfo(src,type);
  self.postMessage({progress:info.width+'×'+info.height+', локальный кодек'});
  if(type==='PNG'&&target==='PDF'&&src[24]===16){if(options?.resize&&Math.max(info.width,info.height)>Number(options.resize))throw Error('Для исходного 16-битного PNG выберите размер «Оригинал».');const r=await export16PDF(src,!!policy.mobile,{preserveHDR:true,remaining:options?.remaining});self.postMessage(r,[r.bytes.buffer]);return}
  if(type==='PNG'&&['JPEG','TIFF','WebP','AVIF','ICO'].includes(target)&&info.bits?.[0]===16){
   const {prepareHDRRasterAuto,describeHDRRaster}=await import('./hdr-convert.mjs?v=0184');
   self.postMessage({progress:'Готовим совместимую 8-битную копию; исходный PNG не меняется.'});
   const prepared=await prepareHDRRasterAuto(src,target,{allowLoss:options?.allowHDRRaster===true,mobile:!!policy.mobile,policy,options});
   planSize(info,options,policy);
   await initMagick(await loadWasm(),policy);
   const r=describeHDRRaster(convertMagick(prepared.bytes,'PNG',target,{...options,jpeg16RGB:target==='JPEG',hdrRasterRGB:target==='TIFF'},policy),prepared);
   self.postMessage(r,[r.bytes.buffer]);return;
  }
  if((info.bits||[]).some(b=>b>8))throw Error('Для 16-битного/HDR исходника этот выходной формат пока не поддерживается без потери точности.');
  if(!options?.pdfIcc)planSize(info,options,policy);
  await initMagick(await loadWasm(),policy);
  const r=convertMagick(src,type,target,options,policy);
  self.postMessage(r,[r.bytes.buffer]);
 }catch(error){self.postMessage({error:error?.message||String(error)})}
};
