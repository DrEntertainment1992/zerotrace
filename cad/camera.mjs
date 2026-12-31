// Display-only quarter turns and fit math in CSS pixels.
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function relativePoint(x,y,ox,oy,rotation=0){
 const u=x-ox,v=oy-y;switch(((rotation%4)+4)%4){case 1:return {x:-v,y:u};case 2:return{x:-u,y:-v};case 3:return{x:v,y:-u};default:return{x:u,y:v}}
}
export function project(x,y,a){const p=relativePoint(x,y,a.ox,a.oy,a.rotation);return {x:a.width/2+a.cx+p.x*a.scale,y:a.height/2+a.cy+p.y*a.scale}}
export function unproject(x,y,a){
 let u=(x-a.width/2-a.cx)/a.scale,v=(y-a.height/2-a.cy)/a.scale;
 switch(((a.rotation%4)+4)%4){case 1:[u,v]=[v,-u];break;case 2:[u,v]=[-u,-v];break;case 3:[u,v]=[-v,u];break}
 return {x:a.ox+u,y:a.oy-v}
}
export function screenBounds(bounds,a){
 const p=project(bounds[0],bounds[1],a),q=project(bounds[2],bounds[3],a);
 return [Math.min(p.x,q.x),Math.min(p.y,q.y),Math.max(p.x,q.x),Math.max(p.y,q.y)];
}
export function fitCamera(bounds,a,pad=14){
 const [x0,y0,x1,y1]=bounds,odd=(a.rotation||0)%2!==0;
 const w=Math.max(1e-8,odd?y1-y0:x1-x0),h=Math.max(1e-8,odd?x1-x0:y1-y0);
 const scale=clamp(Math.min(Math.max(1,a.width-2*pad)/w,Math.max(1,a.height-2*pad)/h),1e-14,1e9);
 const mid=relativePoint((x0+x1)/2,(y0+y1)/2,a.ox,a.oy,a.rotation);
 return {scale,cx:-mid.x*scale,cy:-mid.y*scale};
}
export function initialRegion(w,h,existing){
 const margin=18,min=48;
 if(existing){
  const [a,b,c,d]=existing, x0=clamp(a,margin,w-margin-min),y0=clamp(b,margin,h-margin-min);
  return [x0,y0,clamp(c,x0+min,w-margin),clamp(d,y0+min,h-margin)];
 }
 return [w*.12,h*.16,w*.88,h*.84]
}
export function hitRegion(rect,p,radius=34){
 const [x0,y0,x1,y1]=rect;
 const corners=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]];
 let best=-1,bestDist=radius;
 corners.forEach(([x,y],i)=>{const d=Math.hypot(p.x-x,p.y-y);if(d<=bestDist){bestDist=d;best=i}});
 return best<0?'move':best;
}
export function dragRegion(rect,mode,dx,dy,w,h,min=40){
 let [x0,y0,x1,y1]=rect;const m=10;
 if(mode==='move'){
  dx=clamp(dx,m-x0,w-m-x1);dy=clamp(dy,m-y0,h-m-y1);
  return [x0+dx,y0+dy,x1+dx,y1+dy]
 }
 if(mode===0||mode===2)x0=clamp(x0+dx,m,x1-min);else x1=clamp(x1+dx,x0+min,w-m);
 if(mode===0||mode===1)y0=clamp(y0+dy,m,y1-min);else y1=clamp(y1+dy,y0+min,h-m);
 return[x0,y0,x1,y1]
}
export function regionBounds(rect,a){const p=unproject(rect[0],rect[1],a),q=unproject(rect[2],rect[3],a);return [Math.min(p.x,q.x),Math.min(p.y,q.y),Math.max(p.x,q.x),Math.max(p.y,q.y)]}
