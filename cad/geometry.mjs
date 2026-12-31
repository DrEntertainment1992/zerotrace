// SPDX-License-Identifier: GPL-3.0-only
// Bounded 2D model-space preview; no HTML/SVG or external references.
import {PackedGeometry,geometryBoundsInclude,MAX_PACKED_BYTES} from './packed.mjs?v=01210';
import {isTemplateBlock,transformBounds,MAX_INSTANCES,MAX_TEMPLATES} from './instances.mjs?v=01211';
import {MAX_DWG_VERTICES as MAX_VERTICES,MAX_DWG_VISITS as MAX_VISITS,MAX_DWG_TEXT as MAX_TEXT} from './limits.mjs?v=01212';
const PI=Math.PI,TAU=2*PI,MAX_POLYLINE_VERTICES=500000;
const id=[1,0,0,1,0,0];
const number=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e13;
const pt=x=>x&&number(x.x)&&number(x.y);
function mul(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]}
function transform(m,p){return {x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]}}
function angleSpan(a,b){let sweep=b-a;if(sweep<0)sweep=((sweep%TAU)+TAU)%TAU;return Math.min(TAU,sweep||TAU)}
function ellipse(c,ux,uy,vx,vy,a=0,b=TAU){
 if(!pt(c)||![ux,uy,vx,vy,a,b].every(number))return [];
 const sweep=angleSpan(a,b),steps=Math.max(2,Math.min(144,Math.ceil(sweep/(PI/48))));
 return Array.from({length:steps+1},(_,i)=>{const t=a+sweep*i/steps;return{x:c.x+ux*Math.cos(t)+vx*Math.sin(t),y:c.y+uy*Math.cos(t)+vy*Math.sin(t)}})
}
function arc(c,r,a,b){return r>0?ellipse(c,r,0,0,r,a,b):[]}
function polyline(v,closed){
 if(!Array.isArray(v)||v.length>MAX_POLYLINE_VERTICES)throw Error('Слишком много вершин полилинии');
 if(!v.every(pt))return [];
 const out=v.length?[v[0]]:[],n=v.length-(closed?0:1);
 for(let i=0;i<n;i++){
  const p=v[i],q=v[(i+1)%v.length],bulge=Number(p.bulge)||0,dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
  if(Math.abs(bulge)<1e-8||!d)out.push(q);
  else{
   const theta=4*Math.atan(bulge),off=d*(1-bulge*bulge)/(4*bulge),c={x:(p.x+q.x)/2-dy/d*off,y:(p.y+q.y)/2+dx/d*off},r=Math.hypot(p.x-c.x,p.y-c.y),a=Math.atan2(p.y-c.y,p.x-c.x),steps=Math.min(96,Math.max(2,Math.ceil(Math.abs(theta)/(PI/48))));
   for(let j=1;j<steps;j++){const t=a+theta*j/steps;out.push({x:c.x+r*Math.cos(t),y:c.y+r*Math.sin(t)})}out.push(q);
  }
  if(out.length>MAX_POLYLINE_VERTICES)throw Error('Слишком много сегментов полилинии');
 }
 return out;
}
function spline(e){
 const p=e.controlPoints,k=e.knots,d=e.degree,weights=e.weights;
 if(!Array.isArray(p)||p.length<2||p.length>10000||!p.every(pt)||!Number.isInteger(d)||d<1||d>8||p.length<=d||!Array.isArray(k)||k.length!==p.length+d+1||!k.every(number)||k.some((x,i)=>i&&x<k[i-1]))return [];
 const n=p.length-1,begin=k[d],end=k[n+1];if(!(end>begin))return [];
 const steps=Math.min(4096,Math.max(24,p.length*12));let out=[],span=d;
 for(let j=0;j<=steps;j++){const t=j===steps?end:begin+(end-begin)*j/steps;while(span<n&&t>=k[span+1])span++;
  const v=Array.from({length:d+1},(_,i)=>{const index=span-d+i,w=weights?.[index]??1;return [p[index].x*w,p[index].y*w,w]});
  for(let r=1;r<=d;r++)for(let i=d;i>=r;i--){const a=span-d+i,den=k[a+d-r+1]-k[a],q=den?(t-k[a])/den:0;v[i]=v[i].map((x,z)=>v[i-1][z]*(1-q)+x*q)}
  const [x,y,w]=v[d];if(!number(x/w)||!number(y/w))return [];out.push({x:x/w,y:y/w});
 }
 return out;
}
const aci=['#d9e7f6','#ff6262','#f7db58','#70df83','#59dbea','#6a99ff','#e881ee','#d9e7f6','#909aa8','#bdc8d3'];
function color(index,truth){
 if(Number.isInteger(truth)&&truth>0&&truth<=0xffffff)return '#'+truth.toString(16).padStart(6,'0');
 index=Math.abs(Number(index)||7);if(index<10)return aci[index];
 if(index>=250)return ['#666d78','#88919e','#a1aab5','#b9c3cf','#d1dce9','#e8f1fb'][Math.min(5,index-250)];
 const hue=Math.floor((index-10)/10)*15,light=[58,75,47,63,38,53,30,44,23,35][(index-10)%10];return 'hsl('+hue+',75%,'+light+'%)';
}
export function geometry(db,options={}){
 const blocks=new Map((db.tables?.BLOCK_RECORD?.entries??[]).map(b=>[String(b.name).toLowerCase(),b]));
 const layersMap=new Map((db.tables?.LAYER?.entries??[]).map(l=>[l.name,{name:String(l.name).slice(0,240),color:color(l.colorIndex,l.colorIndex===256?l.color:undefined),visible:!l.off&&!l.frozen,index:l.colorIndex}]));
 const all=[...layersMap.values()];if(all.length>1500)throw Error('Слишком много слоёв');
 const maxVertices=options.maxVertices??MAX_VERTICES,maxText=options.maxText??MAX_TEXT,maxVisits=options.maxVisits??MAX_VISITS,maxPacked=options.maxPackedBytes??MAX_PACKED_BYTES;
 const group=new PackedGeometry(),texts=[],warnings=new Map(),bounds=[Infinity,Infinity,-Infinity,-Infinity];let vertices=0,visits=0,drawn=0,virtualVertices=0,templateBytes=0;
 const templates=[],instances=[],templateCache=new Map(),eligible=new Map();
 function warn(t,count=1){warnings.set(t,(warnings.get(t)||0)+count)}
 function layer(name){name=String(name??'0');if(!layersMap.has(name)){if(all.length>=1500)throw Error('Слишком много слоёв');const l={name:name.slice(0,240),color:aci[7],visible:true,index:7};layersMap.set(name,l);all.push(l)}return layersMap.get(name)}
 function extend(p){if(!pt(p))throw Error('Координаты вне безопасного диапазона');bounds[0]=Math.min(bounds[0],p.x);bounds[1]=Math.min(bounds[1],p.y);bounds[2]=Math.max(bounds[2],p.x);bounds[3]=Math.max(bounds[3],p.y)}
 function path(list,m,l,c,fill=false){
  if(list.length<2)return false;vertices+=list.length;virtualVertices+=list.length;if(vertices>maxVertices)throw Error('Чертёж превышает предел геометрии: '+vertices.toLocaleString('ru-RU')+' вершин из '+maxVertices.toLocaleString('ru-RU'));
  const key=JSON.stringify([l.name,c,fill]),{chunk:g,start}=group.reserve(key,{layer:l.name,color:c,fill},list.length);let at=start;if(group.bytes+templateBytes>maxPacked)throw Error('Превышен бюджет памяти геометрии');
  for(const p of list){const q=transform(m,p);extend(q);geometryBoundsInclude(g.bounds,q.x,q.y);g.data[at++]=q.x;g.data[at++]=q.y}g.data[at++]=NaN;g.data[at]=NaN;return true;
 }
 function instance(block,m,l,c){
  if(!options.instanced)return false;
  if(!eligible.has(block))eligible.set(block,isTemplateBlock(block));
  if(!eligible.get(block))return false;
  const key=JSON.stringify([block.name,l.name,c]);let n=templateCache.get(key);
  if(n===undefined){
   if(templates.length>=MAX_TEMPLATES)throw Error('Слишком много вариантов повторяющихся блоков');
   let template;
   try{template=geometry(db,{model:block.entities,parentLayer:l.name,parentColor:c,template:true})}catch(err){if(!String(err.message).startsWith('Нет поддерживаемой'))throw err;templateCache.set(key,-1);return false}
   const bytes=template.groups.reduce((n,g)=>n+g.data.buffer.byteLength,0);
   templateBytes+=bytes;vertices+=template.vertices;visits+=template.total;
   if(templateBytes+group.bytes>maxPacked||vertices>maxVertices||visits>maxVisits)throw Error('Слишком много уникальной геометрии блоков');
   for(const g of template.groups)layer(g.layer);
   n=templates.length;templateCache.set(key,n);templates.push(template);
  }
  if(n<0)return false;
  const t=templates[n],b=transformBounds(t.bounds,m);
  extend({x:b[0],y:b[1]});extend({x:b[2],y:b[3]});
  if(instances.length>=MAX_INSTANCES)throw Error('Превышен предел экземпляров блоков');
  instances.push({template:n,m,bounds:b});drawn+=t.drawn;virtualVertices+=t.vertices;
  for(const w of t.warnings)warn(w.type,w.count);
  return true;
 }
 function walk(e,m=id,parentLayer='0',parentColor=aci[7],depth=0,stack=new Set()){
  if(++visits>maxVisits)throw Error('Превышен предел раскрытых элементов: '+visits.toLocaleString('ru-RU')+' из '+maxVisits.toLocaleString('ru-RU'));
  if(depth>16)throw Error('Слишком глубокая вложенность блоков');
  if(!e||e.isVisible===false)return;
  const name=String(e.layer||'0'),l=layer(name==='0'&&depth?parentLayer:name),c=e.colorIndex===0?parentColor:e.colorIndex===256||e.colorIndex==null?l.color:color(e.colorIndex,e.color);
  const x=e.extrusionDirection,t=e.type,ocs=['ARC','CIRCLE','LWPOLYLINE','POLYLINE2D','INSERT','TEXT','ATTDEF','ATTRIB','SOLID','HATCH'].includes(t);
  if(ocs&&x&&Math.abs(x.x||0)+Math.abs(x.y||0)>1e-6){warn(t+' (наклонная плоскость)');return}
  if(ocs&&x?.z<-.5)m=mul(m,[-1,0,0,1,0,0]);
  let q=[],fill=false;
  switch(t){
  case 'LINE':q=[e.startPoint,e.endPoint];break;
  case 'CIRCLE':q=arc(e.center,e.radius,0,TAU);break;
  case 'ARC':q=arc(e.center,e.radius,e.startAngle,e.endAngle);break;
  case 'ELLIPSE':{
    const u=e.majorAxisEndPoint,r=e.axisRatio;if(!pt(u)||!number(r)){warn(t);return}
    q=ellipse(e.center,u.x,u.y,-u.y*r,u.x*r,e.startAngle,e.endAngle);break}
  case 'LWPOLYLINE':case 'POLYLINE2D':case 'POLYLINE3D':q=polyline(e.vertices,Boolean(e.flag&1));if(e.constantWidth||e.startWidth||e.endWidth||e.vertices?.some(v=>v.startWidth||v.endWidth))warn('Ширина полилинии');break;
  case 'SPLINE':q=spline(e);break;
  case 'SOLID':case '3DFACE':q=[e.corner1,e.corner2,e.corner4??e.corner3,e.corner3,e.corner1];fill=t==='SOLID';break;
  case 'POINT':{if(!pt(e.position??e.point)){warn(t);return}const p=e.position??e.point;const d=1e-5;path([{x:p.x-d,y:p.y},{x:p.x+d,y:p.y}],m,l,c);path([{x:p.x,y:p.y-d},{x:p.x,y:p.y+d}],m,l,c);drawn++;return}
  case 'INSERT':case 'DIMENSION':{
   const block=blocks.get(String(e.name??'').toLowerCase());if(!block||stack.has(block)){warn(t+' (блок отсутствует или циклический)');return}
   const b=block.basePoint??{x:0,y:0};
   const p=t==='INSERT'?e.insertionPoint:{x:0,y:0};if(!pt(p)||!pt(b)){warn(t);return}
   const a=t==='INSERT'?(e.rotation||0):0,sx=t==='INSERT'?(e.xScale??1):1,sy=t==='INSERT'?(e.yScale??1):1;
   if(![a,sx,sy].every(number)){warn(t);return}
   const r=t==='INSERT'?(e.rowCount||1):1,cols=t==='INSERT'?(e.columnCount||1):1;if(!Number.isInteger(r)||!Number.isInteger(cols)||r<1||cols<1||r*cols>5000)throw Error('Превышен предел массива блоков');
   const co=Math.cos(a),si=Math.sin(a),s=new Set(stack);s.add(block);
   for(let row=0;row<r;row++)for(let col=0;col<cols;col++){
    const dx=col*(e.columnSpacing||0),dy=row*(e.rowSpacing||0);
    const local=[co*sx,si*sx,-si*sy,co*sy,p.x+co*dx-si*dy-co*sx*b.x+si*sy*b.y,p.y+si*dx+co*dy-si*sx*b.x-co*sy*b.y];
    const world=mul(m,local);if(!instance(block,world,l,c))for(const child of block.entities??[])if(child.type!=='ATTDEF'||!(e.attribs?.length))walk(child,world,l.name,c,depth+1,s);
   }return}
  case 'TEXT':case 'MTEXT':case 'ATTDEF':case 'ATTRIB':{
   if(typeof e.text==='object'&&e.text)e={...e,...e.text};
   const mt=t==='MTEXT',h=e.textHeight,ha=e.halign??0,va=e.valign??0,attachment=e.attachmentPoint??1;
   if((t==='ATTRIB'||t==='ATTDEF')&&(e.flags&1))return;
   let p=mt?e.insertionPoint:((ha!==0||va!==0)&&ha!==3&&ha!==5&&pt(e.endPoint)?e.endPoint:e.startPoint);
   if(!pt(p)||!number(h)||h<=0||typeof e.text!=='string'){warn(t);return}
   if(texts.length>=maxText)throw Error('Слишком много текстовых объектов');
   const txt=e.text.slice(0,1000).replace(/\\P/g,'\n').replace(/%%d/gi,'°').replace(/%%p/gi,'±').replace(/%%c/gi,'⌀').replace(/\\[a-zA-Z][^;\\\n]{0,80};/g,'').replace(/[{}]/g,'');
   const align=mt?(['left','center','right'][(attachment-1)%3]??'left'):(ha===1||ha===4?'center':ha===2?'right':'left');
   const vertical=mt?(['top','middle','bottom'][Math.floor((attachment-1)/3)]??'top'):(ha===4?'middle':(['baseline','bottom','middle','top'][va]??'baseline'));
   let a=mt&&pt(e.direction)&&Math.hypot(e.direction.x,e.direction.y)>1e-8?Math.atan2(e.direction.y,e.direction.x):(e.rotation||0);
   let fitWidth=null;
   if(!mt&&(ha===3||ha===5)&&pt(e.endPoint)){
    const dx=e.endPoint.x-p.x,dy=e.endPoint.y-p.y;
    if(Math.hypot(dx,dy)>1e-10){a=Math.atan2(dy,dx);const q=transform(m,e.endPoint),z=transform(m,p);fitWidth=Math.hypot(q.x-z.x,q.y-z.y)}
   }
   const p2=transform(m,p),u=[m[0]*Math.cos(a)+m[2]*Math.sin(a),m[1]*Math.cos(a)+m[3]*Math.sin(a)],v=[-m[0]*Math.sin(a)+m[2]*Math.cos(a),-m[1]*Math.sin(a)+m[3]*Math.cos(a)],height=h*Math.hypot(...v),angle=Math.atan2(u[1],u[0]),widthFactor=Math.max(.05,Math.min(20,(e.xScale>0?e.xScale:1)*Math.hypot(...u)/Math.max(1e-12,Math.hypot(...v))));
   if(!number(height)||height<=0||!number(angle)){warn(t);return}
   const lines=txt.split('\n').slice(0,20),lineHeight=mt&&number(e.lineSpacing)&&e.lineSpacing>0?Math.max(.5,Math.min(4,e.lineSpacing))*1.25:1.25;
   const approxW=fitWidth??height*Math.min(1000,Math.max(1,...lines.map(x=>x.length)))*.55*widthFactor,blockH=height*(1.15+(lines.length-1)*lineHeight),left=align==='center'?-approxW/2:align==='right'?-approxW:0,top=vertical==='top'?0:vertical==='middle'?blockH/2:vertical==='bottom'?blockH:height*.8;
   extend(p2);for(const xx of [left,left+approxW])for(const yy of [top,top-blockH])extend({x:p2.x+xx*Math.cos(angle)-yy*Math.sin(angle),y:p2.y+xx*Math.sin(angle)+yy*Math.cos(angle)});
   texts.push({layer:l.name,color:c,x:p2.x,y:p2.y,h:height,a:angle,text:txt,align,vertical,widthFactor,fitWidth,lineHeight});drawn++;return}
  case 'HATCH':{
   for(const b of e.boundaryPaths??[]){if(b.vertices)path(polyline(b.vertices,true),m,l,c,false);
    else for(const edge of b.edges??[]){if(edge.type===1)path([edge.start,edge.end].filter(pt),m,l,c);else if(edge.type===2)path(arc(edge.center,edge.radius,edge.isCCW===false?edge.endAngle:edge.startAngle,edge.isCCW===false?edge.startAngle:edge.endAngle),m,l,c);else warn('HATCH (сложная граница)')}}
   warn('HATCH (показана только граница)');drawn++;return}
  default:warn(t??'UNKNOWN');return;
  }
  if(!q.every(pt)||!path(q,m,l,c,fill))warn(t);else drawn++;
 }
 // Use only Model Space. No layouts, external references, 3D surfaces or hidden programs.
 const model=options.model??blocks.get('*model_space')?.entities??db.entities??[];
 for(const e of model)walk(e,id,options.parentLayer??'0',options.parentColor??aci[7],options.template?1:0);
 if(!drawn||!bounds.every(Number.isFinite))throw Error('Нет поддерживаемой 2D-геометрии в пространстве модели');
 const groups=group.finish();
 return {groups,texts,layers:all.map(({name,color,visible})=>({name,color,visible})),bounds,drawn,vertices,virtualVertices,templates,instances,total:model.length,warnings:[...warnings].map(([type,count])=>({type,count}))};
}
