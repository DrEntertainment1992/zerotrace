import {imageInfo,planSize} from './formats.js';
import {checkConverterSize} from './converter-limits.mjs?v=017';
import {initMagick,convertMagick} from './magick-core.js?v=0174';
import {export16PDF} from './png-depth.mjs?v=0152';
import {loadWasm} from './wasm-loader.js';
self.onmessage=async e=>{
 const {input,file,type,target,options,policy}=e.data;
 try{
  checkConverterSize(file?.size??input?.byteLength,type,policy);
  const src=new Uint8Array(file?await file.arrayBuffer():input),info=imageInfo(src,type);
  self.postMessage({progress:info.width+'×'+info.height+', локальный кодек'});
  if(type==='PNG'&&target==='PDF'&&src[24]===16){if(options?.resize&&Math.max(info.width,info.height)>Number(options.resize))throw Error('Для исходного 16-битного PNG выберите размер «Оригинал».');const r=await export16PDF(src,!!policy.mobile,{preserveHDR:true,remaining:options?.remaining});self.postMessage(r,[r.bytes.buffer]);return}
  if(type==='PNG'&&target==='JPEG'&&info.bits?.[0]===16){
   const {prepareJPEG16,describeJPEG16}=await import('./jpeg16.mjs?v=0174');
   self.postMessage({progress:'Готовим 8-битный JPEG; исходный PNG не меняется.'});
   const prepared=prepareJPEG16(src,{allowLoss:options?.allowJPEG16===true,mobile:!!policy.mobile});
   planSize(info,options,policy);
   await initMagick(await loadWasm(),policy);
   const r=describeJPEG16(convertMagick(prepared.bytes,'PNG','JPEG',{...options,jpeg16RGB:true},policy),prepared);
   self.postMessage(r,[r.bytes.buffer]);return;
  }
  if((info.bits||[]).some(b=>b>8))throw Error('Для 16-битного/HDR исходника этот выходной формат пока не поддерживается без потери точности.');
  if(!options?.pdfIcc)planSize(info,options,policy);
  await initMagick(await loadWasm(),policy);
  const r=convertMagick(src,type,target,options,policy);
  self.postMessage(r,[r.bytes.buffer]);
 }catch(error){self.postMessage({error:error?.message||String(error)})}
};
