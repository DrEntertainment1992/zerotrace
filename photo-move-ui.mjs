import {patchWeight,patchTone,patchBlend} from './patch-tools.mjs?v=0151';
import {paintOperations,rectangle} from './pdf-edit-core.mjs?v=014';
export function paintMove(ctx,o,sx,sy){
 if(o.patch)return paintPatch(ctx,o,sx,sy);
 const canvas=ctx.canvas,x=Math.round(o.x*sx),y=Math.round(o.y*sy),r=Math.round((o.x+o.w)*sx),b=Math.round((o.y+o.h)*sy),w=Math.max(1,r-x),h=Math.max(1,b-y),dx=Math.round(o.dx*sx),dy=Math.round(o.dy*sy),dw=Math.max(1,Math.round((o.dx+o.w)*sx)-dx),dh=Math.max(1,Math.round((o.dy+o.h)*sy)-dy);
 const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;tmp.getContext('2d').drawImage(canvas,x,y,w,h,0,0,w,h);
 if(o.cut){ctx.fillStyle=o.color;ctx.fillRect(x,y,w,h)}
 ctx.clearRect(dx,dy,dw,dh);ctx.drawImage(tmp,0,0,w,h,dx,dy,dw,dh);tmp.width=tmp.height=0
}
export function paintLayerPreview(ctx,base,ops,floating,sx,sy){
 ctx.drawImage(base,0,0,ctx.canvas.width,ctx.canvas.height);
 for(const o of ops){if(o.type==='move')paintMove(ctx,o,sx,sy);else paintOperations(ctx,[o],sx,sy)}
 if(floating)paintMove(ctx,floating,sx,sy)
}
export function strokeSelection(ctx,r,sx,sy){ctx.save();ctx.scale(sx,sy);ctx.strokeStyle='#287bd1';ctx.lineWidth=2/sx;ctx.setLineDash([6/sx,4/sx]);ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.restore()}

function paintPatch(ctx,o,sx,sy){
 const cw=ctx.canvas.width,ch=ctx.canvas.height,x=Math.round(o.x*sx),y=Math.round(o.y*sy),dx=Math.round(o.dx*sx),dy=Math.round(o.dy*sy),w=Math.max(1,Math.min(cw-x,cw-dx,Math.round(o.w*sx))),h=Math.max(1,Math.min(ch-y,ch-dy,Math.round(o.h*sy))),op={...o,x,y,dx,dy,w,h};
 const source=ctx.getImageData(dx-1,dy-1,w+2,h+2),target=ctx.getImageData(x-1,y-1,w+2,h+2),out=ctx.createImageData(w,h),stride=(w+2)*4;
 // For overlapping regions use absolute read coordinates from a snapshot of the perimeter.
 const tone=patchTone(op,cw,ch,(px,py,k)=>{if(px>=x-1&&px<=x+w&&py>=y-1&&py<=y+h)return target.data[(py-y+1)*stride+(px-x+1)*4+k];return source.data[(py-dy+1)*stride+(px-dx+1)*4+k]},255,4);
 const feather=o.feather*Math.min(sx,sy);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=(j+1)*stride+(i+1)*4,t=(j*w+i)*4,weight=patchWeight(i,j,w,h,feather);
  if(weight>=1&&!o.matchTone){out.data.set(source.data.subarray(k,k+4),t);continue}
  if(weight<=0){out.data.set(target.data.subarray(k,k+4),t);continue}
  const r=patchBlend(target.data.subarray(k,k+4),source.data.subarray(k,k+4),weight,tone,255,4);out.data.set(r,t)
 }
 ctx.putImageData(out,x,y)
}
