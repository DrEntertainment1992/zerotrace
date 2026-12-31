import {uniformScale} from './instances.mjs?v=01211';
import {screenBounds} from './camera.mjs?v=0124';
// Path2D is created once for each reusable block, not once for every placement.
export function makePaths(groups,ox=0,oy=0){
 const paths=[];let lastFill=null;
 for(const g of groups){
  const join=g.fill&&lastFill&&lastFill.layer===g.layer&&lastFill.color===g.color;
  const path=join?lastFill.path:new Path2D(),v=g.data;let move=true;
  for(let i=0;i<v.length;i+=2){
   if(!Number.isFinite(v[i])){if(g.fill&&!move)path.closePath();move=true;continue}
   const x=v[i]-ox,y=v[i+1]-oy;if(move)path.moveTo(x,y);else path.lineTo(x,y);move=false;
  }
  if(join){const a=lastFill.bounds,b=g.bounds;a[0]=Math.min(a[0],b[0]);a[1]=Math.min(a[1],b[1]);a[2]=Math.max(a[2],b[2]);a[3]=Math.max(a[3],b[3])}
  else{const item={layer:g.layer,color:g.color,fill:g.fill,path,bounds:[...g.bounds]};paths.push(item);lastFill=g.fill?item:null}
 }
 return paths;
}
const MAX_CACHE=12*1024**2,MAX_DIM=384;
function paint(ctx,g,path=g.path){ctx.strokeStyle=g.color;if(g.fill){ctx.fillStyle=g.color;ctx.fill(path)}else ctx.stroke(path)}
function onScreen(b,a){const v=screenBounds(b,a);const [x0,y0,x1,y1]=a.clip??[0,0,a.width,a.height];return v[2]>=x0-2&&v[3]>=y0-2&&v[0]<=x1+2&&v[1]<=y1+2}
export class InstanceRenderer{
 constructor(data){this.templates=data.templates.map(t=>({paths:makePaths(t.groups),bounds:t.bounds}));this.instances=data.instances;this.cache=new Map();this.bytes=0}
 clearCache(){for(const v of this.cache.values()){v.canvas.width=1;v.canvas.height=1}this.cache.clear();this.bytes=0}
 raster(t,index,q,app){
  const [x0,y0,x1,y1]=t.bounds,ratio=2**(Math.ceil(Math.log2(q)*4)/4),pad=Math.ceil(app.dpr*2),w=Math.ceil((x1-x0)*ratio)+pad*2,h=Math.ceil((y1-y0)*ratio)+pad*2;
  if(![w,h,ratio].every(Number.isFinite)||w<1||h<1||w>MAX_DIM||h>MAX_DIM)return null;
  const key=index+':'+ratio+':'+app.dpr;let v=this.cache.get(key);
  if(v){this.cache.delete(key);this.cache.set(key,v);return v}
  while(this.bytes+w*h*4>MAX_CACHE&&this.cache.size){const [k,v]=this.cache.entries().next().value;this.bytes-=v.bytes;v.canvas.width=1;v.canvas.height=1;this.cache.delete(k)}
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');if(!c)return null;
  c.setTransform(ratio,0,0,ratio,pad-x0*ratio,pad-y0*ratio);c.lineWidth=app.dpr/ratio;c.lineCap='round';c.lineJoin='round';
  for(const g of t.paths)if(app.visible.get(g.layer)!==false)paint(c,g);
  v={canvas,x:x0-pad/ratio,y:y0-pad/ratio,w:w/ratio,h:h/ratio,bytes:w*h*4};this.bytes+=v.bytes;this.cache.set(key,v);return v;
 }
 draw(ctx,app){
  for(const i of this.instances){
   if(!onScreen(i.bounds,app))continue;
   const t=this.templates[i.template],m=i.m,scale=uniformScale(m);
   if(scale){
    const raster=app.disableRaster?null:this.raster(t,i.template,scale*app.scale*app.dpr,app);
    ctx.save();ctx.transform(m[0],m[1],m[2],m[3],m[4]-app.ox,m[5]-app.oy);
    if(raster)ctx.drawImage(raster.canvas,raster.x,raster.y,raster.w,raster.h);
    else{ctx.lineWidth=1/(app.scale*scale);for(const g of t.paths)if(app.visible.get(g.layer)!==false)paint(ctx,g)}
    ctx.restore();
   }else{
    const matrix=new DOMMatrix([m[0],m[1],m[2],m[3],m[4]-app.ox,m[5]-app.oy]);
    for(const g of t.paths)if(app.visible.get(g.layer)!==false){const p=new Path2D();p.addPath(g.path,matrix);paint(ctx,g,p)}
   }
  }
 }
}
