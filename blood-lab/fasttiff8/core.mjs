// One pinned Blood WASM for JPEG/PNG8 -> optimized TIFF8.
// Input gates and original native ABI remain shared with the older paths;
// use the new predictor-aware, independent sample verifier.
import {checkTIFF8Input,nativeTIFF8} from '../tiff8/core.mjs?v=0195';
import {checkJPEGTIFF,nativeJPEGTIFF} from '../jpegtiff/core.mjs?v=0195';
import {verifyTIFFSamples} from '../tiff16/core.mjs?v=0194';
import {decodeRows} from '../../png-depth.mjs';
import {MAX_RESULTS} from '../../formats.js';
const refuse=s=>{throw Error('Blood Fast TIFF8: '+s)};
const round=d=>d?{x:Math.round(d.x*100)/100,y:Math.round(d.y*100)/100}:null;
export const FASTTIFF8_HASH='a511565a05fe957b3bcb761312f6b4d2eaf6c4ee7c699430d1295718c29fb5bc';
export async function makeBloodFastTIFF8(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==FASTTIFF8_HASH)refuse('неверная контрольная сумма');
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)refuse('неожиданные импорты');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
const compression=v=>v.compression===8?(v.predictor===2?'Deflate + Predictor':'Deflate'):'без сжатия';
function checked(bytes,m,options,source,engine){
 if(bytes.length>MAX_RESULTS||bytes.length>(Number.isFinite(options.remaining)?options.remaining:MAX_RESULTS))refuse('лимит результата');
 const v=verifyTIFFSamples(bytes,m,8,source);
 const jpeg=engine==='blood-jpegtiff',note='Blood: '+(jpeg?'JPEG':'PNG')+' → TIFF '+compression(v)+'. Проверены '+v.samples.toLocaleString('ru-RU')+' цветовых сэмплов, DPI и ICC.'+(jpeg?' Ориентация сохранена.':'')+(m.assigned?' Встроен стандартный sRGB согласно исходной декларации.':'')+' Исходный файл не изменён.';
 return {bytes,mime:'image/tiff',width:m.p.width,height:m.p.height,metadata:{sourceDpi:round(m.dpi),outputDpi:round(v.dpi),iccPresent:!!m.icc,iccPreserved:m.icc&&!m.assigned?true:null,profileBytes:m.icc?.length||0,sourceDepth:8,outputDepth:8,engine,iccAssigned:!!m.assigned,note}};
}
export async function pilotFastTIFF8(input,policy,options={},init,report=()=>{}){
 const m=checkTIFF8Input(input,policy,options);report('Blood: PNG → оптимизированный TIFF 8 бит');
 const bytes=nativeTIFF8(await init('fasttiff8'),input,m);
 return checked(bytes,m,options,decodeRows(m.p),'blood-tiff8');
}
export async function pilotFastJPEGTIFF(input,policy,options={},init,report=()=>{}){
 const m=checkJPEGTIFF(input,policy,options);report('Blood: JPEG → оптимизированный TIFF 8 бит');
 const {bytes,source}=nativeJPEGTIFF(await init('fasttiff8'),input,m);
 return checked(bytes,m,options,source,'blood-jpegtiff');
}
