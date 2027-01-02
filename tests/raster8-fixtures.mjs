import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
export function tiffFixture(w,h,{le=true,ch=3,comp=8,predictor=1,profile=ch>=3,dpi=true,unit=2,orientation=1,alpha=2,page=false,extra=null}={}){
 const row=w*ch,rps=Math.min(h,17),n=Math.ceil(h/rps),strips=[];
 for(let s=0;s<n;s++){
  const nr=Math.min(rps,h-s*rps),raw=new Uint8Array(row*nr),d=new DataView(raw.buffer);
  for(let y=0;y<nr;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
   let v=(x*331+(s*rps+y)*719+k*16395)&255;if(predictor===2&&x)v=(v-((x-1)*331+(s*rps+y)*719+k*16395))&255;
   d.setUint8(y*row+(x*ch+k),v);
  }strips.push(comp===1?raw:zlibSync(raw,{level:3}));
 }
 const tags=[],mk=(tag,type,a)=>{const b=new Uint8Array(a.length*(type===3?2:type===4?4:type===5?8:1)),d=new DataView(b.buffer);a.forEach((v,i)=>{if(type===3)d.setUint16(2*i,v,le);else if(type===4)d.setUint32(4*i,v,le);else if(type===5){d.setUint32(8*i,v[0],le);d.setUint32(8*i+4,v[1],le)}else b[i]=v});tags.push({tag,type,n:a.length,b})};
 mk(256,4,[w]);mk(257,4,[h]);mk(258,3,Array(ch).fill(8));mk(259,3,[comp]);mk(262,3,[ch<3?1:2]);mk(273,4,Array(n).fill(0));mk(274,3,[orientation]);mk(277,3,[ch]);mk(278,4,[rps]);mk(279,4,strips.map(s=>s.length));mk(284,3,[1]);mk(317,3,[predictor]);mk(339,3,Array(ch).fill(1));if(ch===2||ch===4)mk(338,3,[alpha]);if(dpi){mk(282,5,[[300,1]]);mk(283,5,[[200,1]]);mk(296,3,[unit])}if(profile)mk(34675,7,Array.from(standardSRGB()));if(extra)mk(...extra);
 tags.sort((a,b)=>a.tag-b.tag);let pos=8+2+tags.length*12+4;for(const t of tags){if(t.b.length>4){t.off=pos;pos+=t.b.length;pos+=(pos%2)}}const offsetTag=tags.find(t=>t.tag===273),od=new DataView(offsetTag.b.buffer);let end=pos;strips.forEach((s,i)=>{od.setUint32(4*i,end,le);end+=s.length});
 const out=new Uint8Array(end),d=new DataView(out.buffer);out.set(le?[73,73]:[77,77]);d.setUint16(2,42,le);d.setUint32(4,8,le);d.setUint16(8,tags.length,le);tags.forEach((t,i)=>{const p=10+12*i;d.setUint16(p,t.tag,le);d.setUint16(p+2,t.type,le);d.setUint32(p+4,t.n,le);if(t.off){d.setUint32(p+8,t.off,le);out.set(t.b,t.off)}else out.set(t.b,p+8)});if(page)d.setUint32(10+tags.length*12,8,le);strips.forEach(s=>{out.set(s,pos);pos+=s.length});return out;
}
export function bmpFixture(w,h,{bits=24,top=false,dpi=true,used=0,compression=0}={}){
 const palette=bits<24?(used||2**bits):0,off=54+palette*4,stride=Math.ceil(w*bits/32)*4,b=new Uint8Array(off+stride*h),d=new DataView(b.buffer);
 b[0]=66;b[1]=77;d.setUint32(2,b.length,true);d.setUint32(10,off,true);d.setUint32(14,40,true);d.setInt32(18,w,true);d.setInt32(22,top?-h:h,true);d.setUint16(26,1,true);d.setUint16(28,bits,true);d.setUint32(30,compression,true);d.setUint32(34,stride*h,true);
 if(dpi){d.setInt32(38,11811,true);d.setInt32(42,7874,true)}d.setUint32(46,used,true);
 for(let i=0;i<palette;i++){const p=54+i*4;b[p]=(i*13)&255;b[p+1]=(i*29+17)&255;b[p+2]=(i*37+41)&255}
 for(let y=0;y<h;y++){const p=off+(top?y:h-1-y)*stride;for(let x=0;x<w;x++){
  if(bits===24){b[p+x*3]=(x*3+y*7)&255;b[p+x*3+1]=(x*5+y*11)&255;b[p+x*3+2]=(x*17+y*23)&255}
  else {const v=(x*3+y*7)%palette;if(bits===8)b[p+x]=v;else if(bits===4)b[p+(x>>1)]|=v<<(x%2===0?4:0);else b[p+(x>>3)]|=v<<(7-x%8);}
 }}
 return b;
}
