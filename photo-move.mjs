// Pixel-coordinate selection and native scanline movement. No resampling.
// A rectangle replaces the destination samples, including alpha.
import {parsePNG,decodeRows,inspect16,pngICC,dpiOf,chunk,codedSample,overlayLinear,linearSample} from './png-depth.mjs?v=015';
import {patchWeight,patchTone,patchBlend} from './patch-tools.mjs?v=0151';
import {zlibSync} from './vendor/fflate/fflate.mjs';
const MiB=1024**2,SIG=Uint8Array.of(137,80,78,71,13,10,26,10);
export const MAX_MOVES=8;
export function pixelRect(a,b,w,h){
 const x=Math.max(0,Math.min(w-1,Math.floor(Math.min(a.x,b.x)))),y=Math.max(0,Math.min(h-1,Math.floor(Math.min(a.y,b.y)))),r=Math.min(w,Math.ceil(Math.max(a.x,b.x))),t=Math.min(h,Math.ceil(Math.max(a.y,b.y)));
 return {x,y,w:Math.max(1,r-x),h:Math.max(1,t-y)}
}
export function clampMove(r,dx,dy,w,h){return {dx:Math.min(w-r.w,Math.max(0,Math.round(dx))),dy:Math.min(h-r.h,Math.max(0,Math.round(dy)))}}
const bounded=(o,w,h,mobile)=>{if(!['x','y','w','h','dx','dy'].every(k=>Number.isSafeInteger(o[k]))||o.x<0||o.y<0||o.w<1||o.h<1||o.x+o.w>w||o.y+o.h>h||o.dx<0||o.dy<0||o.dx+o.w>w||o.dy+o.h>h||o.w*o.h>(mobile?2000000:4000000))throw Error('Область переноса выходит за границы или превышает безопасный размер');return o};
export function rgbFromHex(s){if(!/^#[\da-f]{6}$/i.test(s))throw Error('Некорректный цвет заполнения');return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16))}
export function nativeFill(p,rgb){const m=p.depth===16?65535:255,c=p.depth===16?inspect16(p):null;
 if(c?.cicp)return overlayLinear(rgb,c.cicp).map(v=>Math.round(codedSample(v,c.cicp.transfer)*m));
 return rgb.map(v=>Math.round(v*m/255))
}
function concatenate(parts){const n=parts.reduce((s,v)=>s+v.length,0);if(n>60*MiB)throw Error('PNG превышает допустимый размер');const out=new Uint8Array(n);let t=0;for(const b of parts){out.set(b,t);t+=b.length}return out}
export function movePNG(input,op,fill,mobile=false){
 const p=parsePNG(input);if(p.width*p.height>(mobile?4000000:8000000)||p.interlace||![8,16].includes(p.depth)||![0,2,4,6].includes(p.color))throw Error('Этот растр превышает предел точного перемещения');
 bounded(op,p.width,p.height,mobile);const c=p.depth===16?inspect16(p,mobile):null,profile=pngICC(p),dpi=c?.dpi??dpiOf(p),transparent=c?.transparent;
 if(p.depth===8&&p.list.some(t=>t.type==='tRNS'))throw Error('8-битная прозрачность должна быть декодирована перед переносом');
 if(op.patch&&(!Number.isFinite(op.feather)||op.feather<0||op.feather>100))throw Error('Некорректная растушёвка заплатки');
 if(op.cut&&(!Array.isArray(fill)||fill.length!==3||fill.some(v=>!Number.isInteger(v)||v<0||v>(p.depth===16?65535:255))))throw Error('Не подготовлен цвет заполнения');
 const a=decodeRows(p),bpc=p.depth/8,gray=p.color===0||p.color===4,origAlpha=p.color===4||p.color===6,alpha=origAlpha||!!transparent,ch=alpha?4:3,bpp=ch*bpc,row=1+p.width*bpp,raw=gray||transparent?new Uint8Array(row*p.height):a.raw,ad=new DataView(a.raw.buffer,a.raw.byteOffset,a.raw.byteLength),d=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
 const read=(k)=>bpc===2?ad.getUint16(k):ad.getUint8(k),write=(k,v)=>bpc===2?d.setUint16(k,v):d.setUint8(k,v),max=bpc===2?65535:255;
 if(gray||transparent)for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
  const i=y*a.stride+1+x*a.ch*bpc,j=y*row+1+x*bpp;for(let k=0;k<3;k++)write(j+k*bpc,read(i+(gray?0:k)*bpc));
  if(alpha)write(j+3*bpc,origAlpha?read(i+(a.ch-1)*bpc):transparent.every((v,k)=>read(i+k*bpc)===v)?0:max)
 }
 // Snapshot the complete source before modifying any row, even when regions overlap.
 const cropRow=op.w*bpp,crop=new Uint8Array(cropRow*op.h);
 const sx=op.patch?op.dx:op.x,sy=op.patch?op.dy:op.y;
 for(let y=0;y<op.h;y++){const i=(sy+y)*row+1+sx*bpp;crop.set(raw.subarray(i,i+cropRow),y*cropRow)}
 if(op.cut){const px=new Uint8Array(bpp),view=new DataView(px.buffer);for(let k=0;k<ch;k++){const v=k<3?fill[k]:max;bpc===2?view.setUint16(k*2,v):view.setUint8(k,v)}const strip=new Uint8Array(cropRow);for(let x=0;x<op.w;x++)strip.set(px,x*bpp);for(let y=0;y<op.h;y++)raw.set(strip,(op.y+y)*row+1+op.x*bpp)}
 if(op.patch){
  const readDest=(x,y,k)=>{let i=y*row+1+x*bpp+k*bpc;return bpc===2?d.getUint16(i):d.getUint8(i)},tone=patchTone(op,p.width,p.height,readDest,max,ch),dc=new DataView(crop.buffer),linear=c?.cicp?(v=>linearSample(v,c.cicp.transfer)):null,coded=c?.cicp?(v=>codedSample(v,c.cicp.transfer)):null;
  for(let y=0;y<op.h;y++)for(let x=0;x<op.w;x++){const weight=patchWeight(x,y,op.w,op.h,op.feather);if(weight<=0)continue;const i=y*cropRow+x*bpp,j=(op.y+y)*row+1+(op.x+x)*bpp;
   if(weight===1&&tone.every(v=>v===0)){raw.set(crop.subarray(i,i+bpp),j);continue}
   const old=Array.from({length:ch},(_,k)=>readDest(op.x+x,op.y+y,k)),sample=Array.from({length:ch},(_,k)=>bpc===2?dc.getUint16(i+k*bpc):dc.getUint8(i+k*bpc)),r=patchBlend(old,sample,weight,tone,max,ch,linear,coded);for(let k=0;k<ch;k++)write(j+k*bpc,r[k])
  }
 }else for(let y=0;y<op.h;y++)raw.set(crop.subarray(y*cropRow,(y+1)*cropRow),(op.dy+y)*row+1+op.dx*bpp);
 const h=p.list[0].data.slice();h[9]=alpha?6:2;const keep=new Set(['iCCP','sRGB','gAMA','cHRM','pHYs','cICP','mDCv']);
 const bytes=concatenate([SIG,chunk('IHDR',h),...p.list.filter(t=>keep.has(t.type)&&!(c?.derivedDensity&&t.type==='pHYs')).map(t=>t.raw),...(c?.derivedDensity?[chunk('pHYs',c.derivedDensity)]:[]),chunk('IDAT',zlibSync(raw,{level:3})),chunk('IEND',new Uint8Array())]);
 return {bytes,width:p.width,height:p.height,mime:'image/png',depth16:p.depth===16,hdr:!!c?.hdr,cicp:!!c?.cicp,metadata:{sourceDpi:dpi,outputDpi:dpi,iccPresent:!!profile,iccPreserved:!!profile,sourceDepth:p.depth}}
}
