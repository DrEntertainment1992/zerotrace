import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
export function fixture(w,h,{le=true,ch=3,comp=8,predictor=1,profile=ch>=3,dpi=true,unit=2,orientation=1,alpha=2,page=false,extra=null}={}){
 const row=w*ch*2,rps=Math.min(h,17),n=Math.ceil(h/rps),strips=[];
 for(let s=0;s<n;s++){
  const nr=Math.min(rps,h-s*rps),raw=new Uint8Array(row*nr),d=new DataView(raw.buffer);
  for(let y=0;y<nr;y++)for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
   let v=(x*331+(s*rps+y)*719+k*16395)&65535;if(predictor===2&&x)v=(v-((x-1)*331+(s*rps+y)*719+k*16395))&65535;
   d.setUint16(y*row+2*(x*ch+k),v,le);
  }strips.push(comp===1?raw:zlibSync(raw,{level:3}));
 }
 const tags=[],mk=(tag,type,a)=>{const b=new Uint8Array(a.length*(type===3?2:type===4?4:type===5?8:1)),d=new DataView(b.buffer);a.forEach((v,i)=>{if(type===3)d.setUint16(2*i,v,le);else if(type===4)d.setUint32(4*i,v,le);else if(type===5){d.setUint32(8*i,v[0],le);d.setUint32(8*i+4,v[1],le)}else b[i]=v});tags.push({tag,type,n:a.length,b})};
 mk(256,4,[w]);mk(257,4,[h]);mk(258,3,Array(ch).fill(16));mk(259,3,[comp]);mk(262,3,[ch<3?1:2]);mk(273,4,Array(n).fill(0));mk(274,3,[orientation]);mk(277,3,[ch]);mk(278,4,[rps]);mk(279,4,strips.map(s=>s.length));mk(284,3,[1]);mk(317,3,[predictor]);mk(339,3,Array(ch).fill(1));if(ch===2||ch===4)mk(338,3,[alpha]);if(dpi){mk(282,5,[[300,1]]);mk(283,5,[[200,1]]);mk(296,3,[unit])}if(profile)mk(34675,7,Array.from(standardSRGB()));if(extra)mk(...extra);
 tags.sort((a,b)=>a.tag-b.tag);let pos=8+2+tags.length*12+4;for(const t of tags){if(t.b.length>4){t.off=pos;pos+=t.b.length;pos+=(pos%2)}}const offsetTag=tags.find(t=>t.tag===273),od=new DataView(offsetTag.b.buffer);let end=pos;strips.forEach((s,i)=>{od.setUint32(4*i,end,le);end+=s.length});
 const out=new Uint8Array(end),d=new DataView(out.buffer);out.set(le?[73,73]:[77,77]);d.setUint16(2,42,le);d.setUint32(4,8,le);d.setUint16(8,tags.length,le);tags.forEach((t,i)=>{const p=10+12*i;d.setUint16(p,t.tag,le);d.setUint16(p+2,t.type,le);d.setUint32(p+4,t.n,le);if(t.off){d.setUint32(p+8,t.off,le);out.set(t.b,t.off)}else out.set(t.b,p+8)});if(page)d.setUint32(10+tags.length*12,8,le);strips.forEach(s=>{out.set(s,pos);pos+=s.length});return out;
}
