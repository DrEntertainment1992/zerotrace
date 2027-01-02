import {chunk} from '../png-depth.mjs';
import {standardSRGB} from '../srgb-reference.js';
import {zlibSync} from '../vendor/fflate/fflate.mjs';
const sig=Uint8Array.of(137,80,78,71,13,10,26,10);
export function exif(orientation=1,x=300,y=200){
 const b=new Uint8Array(8+2+4*12+4+16),d=new DataView(b.buffer),set=(i,tag,kind,val)=>{const a=10+i*12;d.setUint16(a,tag,true);d.setUint16(a+2,kind,true);d.setUint32(a+4,1,true);if(kind===3)d.setUint16(a+8,val,true);else d.setUint32(a+8,val,true)};
 d.setUint16(0,0x4949);d.setUint16(2,42,true);d.setUint32(4,8,true);d.setUint16(8,4,true);set(0,274,3,orientation);set(1,282,5,62);set(2,283,5,70);set(3,296,3,2);d.setUint32(62,x,true);d.setUint32(66,1,true);d.setUint32(70,y,true);d.setUint32(74,1,true);return b
}
export function hdrFixture(w,h,{alpha=false,primaries=12,transfer=16,profile=true,dpi=true,orientation=1,exifDpi=true,extra=[],noise=false}={}){
 const color=alpha?6:2,ch=alpha?4:3,head=new Uint8Array(13),v=new DataView(head.buffer);v.setUint32(0,w);v.setUint32(4,h);head[8]=16;head[9]=color;
 const stride=1+w*ch*2,rows=new Uint8Array(stride*h),d=new DataView(rows.buffer);let seed=12345678;
 for(let y=0;y<h;y++){const start=y*stride;for(let x=0;x<w;x++)for(let k=0;k<ch;k++){
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  d.setUint16(start+1+(x*ch+k)*2,alpha&&k===ch-1&&x%3===0?0:((noise===true)||(typeof noise==='number'&&y<h*noise))?seed&65535:(x*331+y*719+k*16395)&65535);
 }rows[start]=1;for(let k=stride-1;k>=1+ch*2;k--)rows[start+k]=(rows[start+k]-rows[start+k-ch*2])&255;}
 const parts=[sig,chunk('IHDR',head)];if(profile)parts.push(chunk('iCCP',Buffer.concat([Buffer.from('Original Color\0\0'),zlibSync(standardSRGB())])));
 parts.push(chunk('cICP',Uint8Array.of(primaries,transfer,0,1)));
 if(transfer===16||transfer===18){const master=new Uint8Array(24),light=new Uint8Array(8),md=new DataView(master.buffer),ld=new DataView(light.buffer);md.setUint16(0,34000);md.setUint32(16,10000000);md.setUint32(20,50);ld.setUint32(0,10000000);ld.setUint32(4,4000000);parts.push(chunk('mDCv',master),chunk('cLLi',light))}
 if(dpi){let den=new Uint8Array(9),dd=new DataView(den.buffer);dd.setUint32(0,11811);dd.setUint32(4,7874);den[8]=1;parts.push(chunk('pHYs',den));}
 if(exifDpi)parts.push(chunk('eXIf',exif(orientation)));
 parts.push(chunk('tEXt',Buffer.from('Author\0private marker')), ...extra.map(([tag,b])=>chunk(tag,b)));
 const z=zlibSync(rows,{level:3}),half=z.length>>1;
 return Buffer.concat([...parts,chunk('IDAT',z.subarray(0,half)),chunk('IDAT',z.subarray(half)),chunk('IEND',new Uint8Array())]);
}
