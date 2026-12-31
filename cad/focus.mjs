// Display-only robust extent analysis. Never delete or filter model geometry.
// A bounded deterministic sample gives each path, text or block placement a vote.
const MAX_SAMPLE=16384;
const span=b=>Math.max(b[2]-b[0],b[3]-b[1]);
const valid=b=>b?.length===4&&b.every(Number.isFinite)&&b[0]<=b[2]&&b[1]<=b[3];
function inside(a,b){return a[0]>=b[0]&&a[1]>=b[1]&&a[2]<=b[2]&&a[3]<=b[3]}
export function dominantBounds(data){
 const full=data.bounds;if(!valid(full)||span(full)<=0)return null;
 const sample=[];let count=0,rng=0x9e3779b9;
 const visible=new Map((data.layers??[]).map(l=>[l.name,l.visible]));
 function record(b){
  if(!valid(b))return;count++;
  if(sample.length<MAX_SAMPLE){sample.push(b);return}
  // Reservoir sampling avoids bias toward the first few layers or chunks.
  rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;
  const i=Math.floor((rng>>>0)/4294967296*count);if(i<MAX_SAMPLE)sample[i]=b;
 }
 for(const g of data.groups??[]){
  if(visible.get(g.layer)===false)continue;
  const a=g.data;let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(let i=0;i<a.length;i+=2){
   const x=a[i],y=a[i+1];
   if(!Number.isFinite(x)||!Number.isFinite(y)){
    if(x1>=x0&&y1>=y0)record([x0,y0,x1,y1]);
    x0=Infinity;y0=Infinity;x1=-Infinity;y1=-Infinity;continue;
   }
   x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  }
  if(x1>=x0&&y1>=y0)record([x0,y0,x1,y1]);
 }
 for(const i of data.instances??[])record(i.bounds);
 for(const t of data.texts??[]){
  if(visible.get(t.layer)===false||![t.x,t.y,t.h].every(Number.isFinite)||t.h<=0)continue;
  // Include anchor and an approximate text envelope without letting a few labels dominate.
  const reach=t.h*Math.max(1,Math.min(1000,String(t.text??'').length))*Math.max(1,t.widthFactor??1);
  if(Number.isFinite(reach))record([t.x-reach,t.y-reach,t.x+reach,t.y+reach]);
 }
 if(sample.length<24)return null; // small drawings have no reliable dominant region
 const sorted=Array.from({length:4},(_,j)=>sample.map(b=>b[j]).sort((a,b)=>a-b));
 for(const trim of [.01,.025,.05]){
  const n=sample.length-1,lo=Math.max(1,Math.floor(n*trim)),hi=Math.min(n-1,Math.ceil(n*(1-trim)));
  const core=[sorted[0][lo],sorted[1][lo],sorted[2][hi],sorted[3][hi]],s=span(core);
  if(!valid(core)||!(s>0))continue;
  const pad=s*.08,b=[core[0]-pad,core[1]-pad,core[2]+pad,core[3]+pad];
  const ratio=span(full)/span(b);
  if(ratio<10)continue;
  const coverage=sample.reduce((n,a)=>n+Number(inside(a,b)),0)/sample.length;
  if(coverage<.9)continue;
  return {bounds:b,coverage,ratio,sampleCount:sample.length};
 }
 return null;
}
