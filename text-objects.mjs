// Text stays in page coordinates and in its original drawing order.
export function textBounds(o,measure){
 const lines=o.text.split('\n'),w=Math.max(1,...lines.map(s=>measure(s,o.size)));
 return {x:o.x,y:o.y,w,h:o.size*(1.18+(lines.length-1)*1.25)};
}
const inside=(p,r,padX=0,padY=padX)=>p.x>=r.x-padX&&p.x<=r.x+r.w+padX&&p.y>=r.y-padY&&p.y<=r.y+r.h+padY;
export function hitText(list,p,measure,padX=0,padY=padX){
 // Exact hits beat nearby touch targets. Newer overlapping text is on top.
 for(const tolerance of [0,1])for(let i=list.length-1;i>=0;i--){
  const o=list[i];
  if(o.type==='erase'&&inside(p,o))break;
  if(o.type==='move'&&(inside(p,o.patch?o:{...o,x:o.dx,y:o.dy})||o.cut&&inside(p,o)))break;
  if(o.type==='text'&&inside(p,textBounds(o,measure),padX*tolerance,padY*tolerance))return i;
 }
 return -1;
}
export function placeText(o,x,y,width,height,measure){
 const r=textBounds(o,measure);
 return {...o,x:Math.max(0,Math.min(x,Math.max(0,width-r.w))),y:Math.max(0,Math.min(y,Math.max(0,height-r.h)))};
}
export function applyTextHistory(list,entry,reverse=false){
 if(entry.slot===undefined){if(reverse)list.pop();else list.push(entry.o)}
 else list[entry.slot]=reverse?entry.before:entry.o;
 return list;
}

// A proportional resize changes font size, never glyph width independently.
// Corners are anchored at the opposite edge in page coordinates.
export const MIN_TEXT_SIZE=6,MAX_TEXT_SIZE=512;
export function textHandles(o,measure,sx,sy,width,height,touch=false){
 const r=textBounds(o,measure),pad=8;
 const clamp=(n,max,scale)=>Math.max(4/scale,Math.min(n,max-4/scale));
 const x1=clamp(r.x-pad/sx,width,sx),x2=clamp(r.x+r.w+pad/sx,width,sx);
 const y1=clamp(r.y-pad/sy,height,sy),y2=clamp(r.y+r.h+pad/sy,height,sy);
 const handles=[{corner:'se',x:x2,y:y2},{corner:'nw',x:x1,y:y1},{corner:'ne',x:x2,y:y1},{corner:'sw',x:x1,y:y2}];
 return {frame:{x:x1,y:y1,w:x2-x1,h:y2-y1},handles:touch||r.w*sx<25||r.h*sy<20?handles.slice(0,1):handles};
}
export function hitTextHandle(handles,p,sx,sy,touch=false){
 const radius=touch?15:9;
 let closest=null,d=radius;
 for(const h of handles){const x=Math.hypot((h.x-p.x)*sx,(h.y-p.y)*sy);if(x<=d){d=x;closest=h}}
 return closest;
}
export function resizeText(o,corner,dx,dy,width,height,measure){
 const r=textBounds(o,measure),left=corner.endsWith('w'),top=corner.startsWith('n');
 const vx=(left?-1:1)*r.w,vy=(top?-1:1)*r.h;
 const factor=1+(dx*vx+dy*vy)/Math.max(1,vx*vx+vy*vy);
 const ax=left?r.x+r.w:r.x,ay=top?r.y+r.h:r.y;
 const maxW=left?ax:width-ax,maxH=top?ay:height-ay;
 const fit=Math.min(maxW/r.w,maxH/r.h);
 const size=Math.max(MIN_TEXT_SIZE,Math.min(MAX_TEXT_SIZE,Math.floor(o.size*fit+1e-8),Math.round(o.size*factor)));
 const scaled={...o,size},b=textBounds(scaled,measure);
 return placeText(scaled,left?ax-b.w:ax,top?ay-b.h:ay,width,height,measure);
}
