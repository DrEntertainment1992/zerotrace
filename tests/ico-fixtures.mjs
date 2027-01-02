import {chunk} from '../png-depth.mjs';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
import {standardSRGB} from '../srgb-reference.js';
export function wrapICO(payload,w,h,bits=32,{colors=0,planes=1,count=1}={}){
 const b=new Uint8Array(22+payload.length),d=new DataView(b.buffer);d.setUint16(2,1,true);d.setUint16(4,count,true);b[6]=w===256?0:w;b[7]=h===256?0:h;b[8]=colors;d.setUint16(10,planes,true);d.setUint16(12,bits,true);d.setUint32(14,payload.length,true);d.setUint32(18,22,true);b.set(payload,22);return b;
}
export function pngICO(w,h,color,{icc=false,dpi=false,depth=8}={}){
 const head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=depth;head[9]=color;
 const ch=({0:1,2:3,4:2,6:4})[color],stride=1+w*ch*(depth/8),rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  const i=y*stride+1+(x*ch+k)*(depth/8),alpha=(ch===2||ch===4)&&k===ch-1,val=alpha?((x+y)%23===0?0:Math.min(255,32+x*4)):((x*2+y*3+k*31)&255);
  if(depth===8)rows[i]=val;else d.setUint16(i,val*257);
 }
 const parts=[Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head)];if(icc)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('sRGB\0\0'),zlibSync(standardSRGB())])));
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,11811);dd.setUint32(4,7874);den[8]=1;parts.push(chunk('pHYs',den));}
 return wrapICO(Buffer.concat([...parts,chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array())]),w,h,ch*8);
}
export function dibICO(w,h,{bits=32,mask=true,zeroAlpha=false,conflict=false,opaque=false,dpi=false}={}){
 const palette=bits<24?2**bits:0,stride=Math.ceil(w*bits/32)*4,maskStride=Math.ceil(w/32)*4,off=40+palette*4,ma=off+stride*h,b=new Uint8Array(ma+h*maskStride),d=new DataView(b.buffer);
 d.setUint32(0,40,true);d.setInt32(4,w,true);d.setInt32(8,2*h,true);d.setUint16(12,1,true);d.setUint16(14,bits,true);d.setUint32(20,stride*h,true);
 if(dpi){d.setInt32(24,11811,true);d.setInt32(28,11811,true)}
 for(let i=0;i<palette;i++){const j=40+4*i;b[j]=i*7&255;b[j+1]=i*5&255;b[j+2]=i*3&255}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const j=off+(h-1-y)*stride,ij=ma+(h-1-y)*maskStride,covered=mask&&(x<3||y<2||x===w-1),a=zeroAlpha?0:covered&&!conflict?0:opaque?255:Math.min(255,50+2*x+y);
  if(covered)b[ij+(x>>3)]|=1<<(7-(x&7));
  if(bits>=24){let i=j+x*bits/8;b[i]=(x+y*2)&255;b[i+1]=(x*2+y)&255;b[i+2]=(x*3+y*3)&255;if(bits===32)b[i+3]=a;}
  else{let v=(x+y)%palette;if(bits===8)b[j+x]=v;else if(bits===4)b[j+(x>>1)]|=v<<(x%2===0?4:0);else b[j+(x>>3)]|=v<<(7-(x%8))}
 }
 return wrapICO(b,w,h,bits,{colors:palette===256?0:palette});
}
