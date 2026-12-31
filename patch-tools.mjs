// Manual sampled-background patch; no inference or remote services.
// Robust local tone adjustment compares the perimeter just outside each region.
const clip=(x,l,h)=>Math.max(l,Math.min(h,x));
export function patchWeight(x,y,w,h,feather){
 const f=Math.min(Math.max(0,feather),Math.min(w,h)/3);
 if(!f)return 1;
 const t=clip(Math.min(x+.5,y+.5,w-x-.5,h-y-.5)/f,0,1);
 return t*t*(3-2*t)
}
export function patchTone(op,width,height,read,max,ch=3){
 if(!op.matchTone)return [0,0,0];
 const offsets=[[],[],[]],step=Math.max(1,Math.floor(Math.min(op.w,op.h)/24));
 const pair=(x,y)=>{
  const ax=op.x+x,ay=op.y+y,bx=op.dx+x,by=op.dy+y;
  if(ax<0||ax>=width||ay<0||ay>=height||bx<0||bx>=width||by<0||by>=height)return;
  if(ch===4&&(read(ax,ay,3)<max*.9||read(bx,by,3)<max*.9))return;
  for(let k=0;k<3;k++)offsets[k].push(read(ax,ay,k)-read(bx,by,k))
 };
 for(let x=0;x<op.w;x+=step){pair(x,-1);pair(x,op.h)}
 for(let y=0;y<op.h;y+=step){pair(-1,y);pair(op.w,y)}
 return offsets.map(a=>{if(a.length<4)return 0;a.sort((x,y)=>x-y);return clip(a[Math.floor(a.length/2)],-max*.125,max*.125)})
}
export function patchBlend(old,sample,weight,offset,max,ch,linear,coded){
 if(weight<=0)return old;
 const srcA=ch===4?sample[3]/max:1,oldA=ch===4?old[3]/max:1,a=weight*srcA+(1-weight)*oldA;
 let out=[];
 for(let k=0;k<3;k++){
  const src=clip(sample[k]+offset[k],0,max);
  if(weight===1){out.push(Math.round(src));continue}
  if(!a){out.push(old[k]);continue}
  const x=linear?linear(src/max):src/max,y=linear?linear(old[k]/max):old[k]/max,m=(weight*srcA*x+(1-weight)*oldA*y)/a;
  out.push(Math.round(clip(coded?coded(m):m,0,1)*max))
 }
 if(ch===4)out.push(Math.round(a*max));return out
}
