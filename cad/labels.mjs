import {relativePoint} from './camera.mjs?v=0124';
// Display-only layout. Coordinates and original text sizes are never changed.
export const MIN_LABEL_PX=12;
export function labelLayout(texts,options,measure){
 const {width:w,height:h,scale:s,cx,cy,ox,oy,visible,readable=true,rotation=0}=options;
 const candidates=[];
 for(let i=0;i<texts.length;i++){
  const t=texts[i];if(visible.get(t.layer)===false)continue;
  const p=relativePoint(t.x,t.y,ox,oy,rotation),x=w/2+cx+p.x*s,y=h/2+cy+p.y*s,natural=t.h*s,angle=rotation*Math.PI/2-t.a;
  if(![x,y,natural,t.a].every(Number.isFinite)||natural<=0||natural>3000)continue;
  const size=Math.min(1000,readable?Math.max(MIN_LABEL_PX,natural):natural);
  if(!readable&&size<.3)continue;
  const lines=String(t.text).split('\n').slice(0,20);
  if(!lines.some(Boolean))continue;
  // Cheap bound before measureText, then accurate rotated screen bounds.
  if(x>w+size*10||x<-size*1000||y>h+size*26||y<-size*26)continue;
  const width=Math.max(1,...lines.map(line=>measure(line,size))),top=-size,bottom=size*.35+(lines.length-1)*size*1.25;
  const co=Math.cos(angle),si=Math.sin(angle);
  const corners=[[0,top],[width,top],[width,bottom],[0,bottom]].map(([u,v])=>[x+co*u-si*v,y+si*u+co*v]);
  const box=[Math.min(...corners.map(p=>p[0]))-2,Math.min(...corners.map(p=>p[1]))-2,Math.max(...corners.map(p=>p[0]))+2,Math.max(...corners.map(p=>p[1]))+2];
  if(box[2]<0||box[0]>w||box[3]<0||box[1]>h)continue;
  candidates.push({i,t,x,y,size,natural,lines,box,angle,expanded:size>natural+.01});
 }
 if(!readable)return {items:candidates,candidates,visible:candidates.length,hidden:0};
 // Native-size labels get priority. Enlarge small labels only when there's room.
 // Grid occupancy keeps dense table drawings inexpensive.
 const order=candidates.sort((a,b)=>Number(a.expanded)-Number(b.expanded)||b.natural-a.natural||a.i-b.i);
 const cells=new Set(),cell=14,items=[];
 function coverage(box){
  const loX=Math.max(0,Math.floor(box[0]/cell)),loY=Math.max(0,Math.floor(box[1]/cell));
  const hiX=Math.min(Math.ceil(w/cell),Math.floor(box[2]/cell)),hiY=Math.min(Math.ceil(h/cell),Math.floor(box[3]/cell));
  const out=[];for(let j=loY;j<=hiY;j++)for(let i=loX;i<=hiX;i++)out.push(i+':'+j);return out;
 }
 for(const a of order){
  const keys=coverage(a.box);
  if(a.expanded&&keys.some(k=>cells.has(k)))continue;
  keys.forEach(k=>cells.add(k));items.push(a);
 }
 return {items,candidates,visible:candidates.length,hidden:candidates.length-items.length};
}

// A tap may target a displayed label or an anchor hidden by decluttering.
export function hitLabel(layout,p,reach=18){
 const d=(a)=>Math.hypot(p.x-a.x,p.y-a.y);
 const direct=layout.items.filter(a=>p.x>=a.box[0]&&p.x<=a.box[2]&&p.y>=a.box[1]&&p.y<=a.box[3]);
 if(direct.length)return direct.sort((a,b)=>d(a)-d(b)||a.i-b.i)[0].t;
 const near=layout.candidates.filter(a=>d(a)<=reach).sort((a,b)=>d(a)-d(b)||a.i-b.i);
 return near[0]?.t??null;
}
export function sheetLabels(texts,bounds,visible){
 return texts.filter(t=>visible.get(t.layer)!==false&&(!bounds||(t.x>=bounds[0]&&t.x<=bounds[2]&&t.y>=bounds[1]&&t.y<=bounds[3])));
}
