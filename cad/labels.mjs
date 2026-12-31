import {relativePoint} from './camera.mjs?v=0124';
// Measure at a fixed font size and scale with the camera, just like geometry.
// No independent minimum size, overlap-dependent enlargement or font snapping.
export const LABEL_REFERENCE_PX=100;
export function labelLayout(texts,options,measure){
 const {width:w,height:h,scale:s,cx,cy,ox,oy,visible,rotation=0}=options;
 const items=[];
 for(let i=0;i<texts.length;i++){
  const t=texts[i];if(visible.get(t.layer)===false)continue;
  const p=relativePoint(t.x,t.y,ox,oy,rotation),x=w/2+cx+p.x*s,y=h/2+cy+p.y*s,size=t.h*s,angle=rotation*Math.PI/2-t.a;
  if(![x,y,size,angle].every(Number.isFinite)||size<=0)continue;
  const lines=String(t.text).split('\n').slice(0,20);
  if(!lines.some(Boolean))continue;
  const align=t.align??'left',vertical=t.vertical??'baseline',lineHeight=t.lineHeight??1.25,co=Math.cos(angle),si=Math.sin(angle);
  const reach=size*(Math.max(1,...lines.map(x=>x.length))*2*Math.max(1,t.widthFactor??1)+lines.length*lineHeight+3)+(t.fitWidth??0)*s;
  if(x+reach<0||x-reach>w||y+reach<0||y-reach>h)continue;
  const ratio=size/LABEL_REFERENCE_PX;
  const ms=lines.map(line=>{const m=measure(line,LABEL_REFERENCE_PX);return typeof m==='number'?{width:m,ascent:LABEL_REFERENCE_PX*.8,descent:LABEL_REFERENCE_PX*.2}:m});
  const baseWidth=Math.max(1,...ms.map(m=>m.width))*ratio;
  const widthFactor=t.fitWidth&&t.fitWidth>0?t.fitWidth*s/baseWidth:(t.widthFactor??1);
  const width=baseWidth*widthFactor,ascent=Math.max(0,...ms.map(m=>m.ascent??LABEL_REFERENCE_PX*.8))*ratio,descent=Math.max(0,...ms.map(m=>m.descent??LABEL_REFERENCE_PX*.2))*ratio,last=(lines.length-1)*size*lineHeight;
  const dy=vertical==='top'?ascent:vertical==='middle'?(ascent-descent-last)/2:vertical==='bottom'?-descent-last:0;
  const left=align==='center'?-width/2:align==='right'?-width:0,right=left+width,top=dy-ascent,bottom=dy+descent+last;
  const corners=[[left,top],[right,top],[right,bottom],[left,bottom]].map(([u,v])=>[x+co*u-si*v,y+si*u+co*v]);
  const box=[Math.min(...corners.map(p=>p[0]))-2,Math.min(...corners.map(p=>p[1]))-2,Math.max(...corners.map(p=>p[0]))+2,Math.max(...corners.map(p=>p[1]))+2];
  if(box[2]<0||box[0]>w||box[3]<0||box[1]>h)continue;
  items.push({i,t,x,y,size,lines,box,angle,align,dy,widthFactor,lineHeight});
 }
 return {items,visible:items.length,hidden:0};
}
export function sheetLabels(texts,bounds,visible){
 return texts.filter(t=>visible.get(t.layer)!==false&&(!bounds||(t.x>=bounds[0]&&t.x<=bounds[2]&&t.y>=bounds[1]&&t.y<=bounds[3])));
}
