import {paintOperations,rectangle} from './pdf-edit-core.mjs?v=014';
export function paintMove(ctx,o,sx,sy){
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
