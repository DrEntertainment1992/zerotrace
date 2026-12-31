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
