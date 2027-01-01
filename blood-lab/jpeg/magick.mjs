import {ImageMagick,MagickReadSettings} from '../../vendor/magick/index.js';
import {initMagick} from '../../magick-core.js';
import {loadWasm} from '../../wasm-loader.js';
export async function initJPEGMagick(wasm){
 await initMagick(wasm||await loadWasm(),{maxSide:8192,maxPixels:4_000_000,budget:128*1024*1024});
}
export function magickDecode(bytes,{width,height}){
 return ImageMagick.read(bytes,new MagickReadSettings({format:'JPEG'}),im=>{
  if(im.width!==width||im.height!==height)throw Error('Размеры JPEG не совпадают.');
  return im.getPixels(p=>p.toByteArray(0,0,width,height,'RGBA'));
 });
}
