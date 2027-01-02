// Explicit 16-bit PNG -> conventional 8-bit JPEG preparation.
// Never relabel HDR samples with an SDR profile. Raw SDR RGB ICC is retained;
// cICP (higher priority than iCCP) is converted to actual sRGB samples first.
import {parsePNG,inspect16,decodeRows,chunk,linearSample} from './png-depth.mjs';
import {zlibSync} from './vendor/fflate/fflate.mjs';
import {standardSRGB} from './srgb-reference.js';
const sig=Uint8Array.of(137,80,78,71,13,10,26,10);
function join(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}
const clamp=v=>Math.max(0,Math.min(1,v));
const quant=v=>Math.round(clamp(v)*255);
const TO_SRGB={
 1:[1,0,0,0,1,0,0,0,1],
 9:[1.660491,-.587641,-.07285,-.12455,1.1329,-.00835,-.018151,-.100579,1.11873],
 12:[1.22494,-.22494,0,-.042057,1.042057,0,-.019638,-.078636,1.098274]
};
// Luminance shoulder, not an HDR-display reproduction. Reference white 203
// cd/m² (PQ) or 75% HLG signal. Compress highlights, clip out-of-gamut RGB.
function hdrScale(r,g,b){
 const y=.2126*r+.7152*g+.0722*b;if(y<=.75)return 1;
 return (.75+.25*(-Math.expm1(-(y-.75)/.25)))/y;
}
const encodeSRGB=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
export function prepareJPEG16(bytes,{allowLoss=false,mobile=false}={}){
 if(!allowLoss)throw Error('JPEG 8 бит: разрешите снижение разрядности в предупреждении под файлом. Для HDR цвет переводится в SDR.');
 const p=parsePNG(bytes),c=inspect16(p,mobile),{raw,stride,ch}=decodeRows(p),view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
 const gray=p.color===0||p.color===4,hasAlpha=p.color===4||p.color===6,alpha=hasAlpha||!!c.transparent,channels=alpha?4:3;
 const outputStride=1+p.width*channels,out=new Uint8Array(outputStride*p.height);
 let transfer=null,m=null;
 if(c.cicp){
  m=TO_SRGB[c.cicp.primaries];const t=c.cicp.transfer,ref=t===16?203/10000:t===18?linearSample(.75,18):1;
  transfer=Float32Array.from({length:65536},(_,i)=>linearSample(i/65535,t)/ref);
 }
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
  const i=y*stride+1+x*ch*2,j=y*outputStride+1+x*channels;
  const r=view.getUint16(i),g=gray?r:view.getUint16(i+2),b=gray?r:view.getUint16(i+4);
  if(transfer){
   const R=transfer[r],G=transfer[g],B=transfer[b];
   const lr=m[0]*R+m[1]*G+m[2]*B,lg=m[3]*R+m[4]*G+m[5]*B,lb=m[6]*R+m[7]*G+m[8]*B;
   const scale=c.hdr?hdrScale(lr,lg,lb):1;
   out[j]=quant(encodeSRGB(clamp(lr*scale)));out[j+1]=quant(encodeSRGB(clamp(lg*scale)));out[j+2]=quant(encodeSRGB(clamp(lb*scale)));
  }else{out[j]=Math.round(r/257);out[j+1]=Math.round(g/257);out[j+2]=Math.round(b/257);}
  if(alpha){const transparent=c.transparent&&(gray?r===c.transparent[0]:r===c.transparent[0]&&g===c.transparent[1]&&b===c.transparent[2]);
    out[j+3]=hasAlpha?Math.round(view.getUint16(i+(ch-1)*2)/257):transparent?0:255;}
 }
 return assembleSDRPNG(p,c,out,alpha);
}
export function assembleSDRPNG(p,c,out,alpha){
 const header=Uint8Array.from(p.list[0].data);header[8]=8;header[9]=alpha?6:2;
 const colorChunks=c.cicp?[chunk('iCCP',join([new TextEncoder().encode('sRGB'),Uint8Array.of(0,0),zlibSync(standardSRGB())]))]:p.list.filter(v=>['iCCP','sRGB','gAMA','cHRM'].includes(v.type)).map(v=>v.raw);
 const phys=c.derivedDensity?chunk('pHYs',c.derivedDensity):p.list.find(v=>v.type==='pHYs')?.raw;
 const png=join([sig,chunk('IHDR',header),...colorChunks,...(phys?[phys]:[]),chunk('IDAT',zlibSync(out,{level:1})),chunk('IEND',new Uint8Array())]);
 return {bytes:png,dpi:c.dpi,colorConverted:!!c.cicp,hdr:c.hdr,sourceProfile:!!c.profile,alpha};
}
export function describeJPEG16(r,prepared){
 const m=r.metadata;m.sourceDepth=16;m.sourceDpi=prepared.dpi?{x:Math.round(prepared.dpi.x*100)/100,y:Math.round(prepared.dpi.y*100)/100}:null;
 m.jpegColorMode=prepared.colorConverted?'converted':'preserved';
 if(prepared.colorConverted)m.iccPreserved=false;
 m.note='PNG 16 бит → JPEG 8 бит с потерей точности. '+(prepared.hdr?'HDR преобразован в SDR sRGB; яркость и цветовой охват изменены. ':prepared.colorConverted?'Цветовое кодирование cICP преобразовано в sRGB. ':'Совместимый исходный ICC сохранён, если присутствовал. ')+(prepared.alpha?'Прозрачность сведена на белый фон. ':'')+'Исходный файл не изменён.';
 return r;
}
