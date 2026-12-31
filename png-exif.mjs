// Parse just IFD0 orientation and physical density. Do not copy private EXIF
// tags, thumbnails, or embedded location information to edited output.
export function readPNGExif(bytes){
 if(bytes.length<14||bytes.length>2*1024**2)throw Error('EXIF PNG: неверный размер');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),order=d.getUint16(0),le=order===0x4949;
 if((!le&&order!==0x4d4d)||d.getUint16(2,le)!==42)throw Error('EXIF PNG: неверный TIFF');
 const p=d.getUint32(4,le);if(p<8||p+2>bytes.length)throw Error('EXIF PNG: неверный IFD');
 const n=d.getUint16(p,le);if(n>512||p+2+12*n+4>bytes.length)throw Error('EXIF PNG: слишком много тегов');
 let orientation=1,x,y,unit=2;const seen=new Set();
 for(let i=0;i<n;i++){
  const q=p+2+12*i,t=d.getUint16(q,le);if(![274,282,283,296].includes(t))continue;
  if(seen.has(t))throw Error('EXIF PNG: повторяющиеся теги DPI/ориентации');seen.add(t);
  const kind=d.getUint16(q+2,le),count=d.getUint32(q+4,le);
  if(count!==1)throw Error('EXIF PNG: неверный тег DPI/ориентации');
  if(t===274||t===296){if(kind!==3)throw Error('EXIF PNG: неверный тип тега');if(t===274)orientation=d.getUint16(q+8,le);else unit=d.getUint16(q+8,le)}
  else{if(kind!==5)throw Error('EXIF PNG: неверная плотность');const a=d.getUint32(q+8,le);if(a+8>bytes.length||a<8)throw Error('EXIF PNG: повреждён DPI');const div=d.getUint32(a+4,le);if(!div)throw Error('EXIF PNG: повреждён DPI');const v=d.getUint32(a,le)/div;if(t===282)x=v;else y=v}
 }
 if(orientation!==1)throw Error('HDR PNG: EXIF Orientation '+orientation+' требует обработки поворота');
 if(![1,2,3].includes(unit))throw Error('EXIF PNG: неизвестная единица DPI');
 if(unit===1||x===undefined&&y===undefined)return {dpi:null};
 if(!(x>0&&y>0))throw Error('EXIF PNG: неполная плотность');
 const mult=unit===3?2.54:1;return {dpi:{x:x*mult,y:y*mult}}
}
export function densityChunkData(dpi){
 const b=new Uint8Array(9),v=new DataView(b.buffer),x=Math.round(dpi.x/.0254),y=Math.round(dpi.y/.0254);
 if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||x<1||y<1||x>0xffffffff||y>0xffffffff)throw Error('EXIF PNG: DPI за пределами pHYs');
 v.setUint32(0,x);v.setUint32(4,y);b[8]=1;return b
}
