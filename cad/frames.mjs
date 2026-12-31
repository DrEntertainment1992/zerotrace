// Display-only detection of axis-aligned rectangular drawing borders.
// No reliance on layer names, drawing units, or paper-size metadata.
const area=b=>(b[2]-b[0])*(b[3]-b[1]);
function intersection(a,b){return Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]))}
const aspect=b=>Math.max(b[2]-b[0],b[3]-b[1])/Math.max(1e-20,Math.min(b[2]-b[0],b[3]-b[1]));
export function detectFrames(groups,bounds){
 const [x0,y0,x1,y1]=bounds,span=Math.max(x1-x0,y1-y0);if(!Number.isFinite(span)||span<=0)return [];
 const epsilon=Math.max(span*1e-5,1e-8),min=span*.019,minimumArea=Math.max(span*span*.001,(x1-x0)*(y1-y0)*.018);
 const H=new Map(),V=new Map(),key=(v,o)=>Math.round((v-o)/epsilon);
 function add(map,coord,lo,hi,origin){
  if(hi-lo<min*.3)return;const k=key(coord,origin);
  let entry=map.get(k);if(!entry){entry={coord,segments:[]};map.set(k,entry)}
  entry.segments.push([lo,hi]);
 }
 for(const g of groups){
  if(g.fill)continue;const a=g.data;let px=NaN,py=NaN;
  for(let i=0;i<a.length;i+=2){
   const x=a[i],y=a[i+1];if(Number.isFinite(px)&&Number.isFinite(x)&&Number.isFinite(y)){
    const dx=Math.abs(x-px),dy=Math.abs(y-py);
    if(dx>=min*.3&&dy<=epsilon)add(H,(y+py)/2,Math.min(px,x),Math.max(px,x),y0);
    if(dy>=min*.3&&dx<=epsilon)add(V,(x+px)/2,Math.min(py,y),Math.max(py,y),x0);
   }px=x;py=y;
  }
 }
 function merge(map){
  for(const entry of map.values()){
   const segs=entry.segments.sort((a,b)=>a[0]-b[0]);const merged=[];
   for(const seg of segs){const last=merged.at(-1);if(last&&seg[0]<=last[1]+epsilon*2)last[1]=Math.max(last[1],seg[1]);else merged.push(seg)}
   entry.segments=merged;
  }
 }
 merge(H);merge(V);
 const buckets=new Map(),candidates=[];let checks=0;
 function vertical(x,lo,hi){const k=key(x,x0);for(let n=k-1;n<=k+1;n++){const e=V.get(n);if(e&&Math.abs(e.coord-x)<=epsilon*2&&e.segments.some(s=>s[0]<=lo+epsilon*2&&s[1]>=hi-epsilon*2))return true}return false}
 // Pair long horizontal edges with the same x endpoints, then confirm verticals.
 const horizontal=[];
 for(const entry of H.values())for(const [lo,hi] of entry.segments)if(hi-lo>=min)horizontal.push({lo,hi,y:entry.coord});
 if(horizontal.length>8000)return [];
 horizontal.sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo));
 for(const e of horizontal){
  const k1=key(e.lo,x0),k2=key(e.hi,x0);
  for(let a=k1-1;a<=k1+1;a++)for(let b=k2-1;b<=k2+1;b++){
   const prev=buckets.get(a+':'+b)??[];
   for(const f of prev){
    if(++checks>80000||candidates.length>1200)break;
    if(Math.abs(e.lo-f.lo)>epsilon*2||Math.abs(e.hi-f.hi)>epsilon*2)continue;
    const rect=[(e.lo+f.lo)/2,Math.min(e.y,f.y),(e.hi+f.hi)/2,Math.max(e.y,f.y)];
    if(rect[3]-rect[1]<min||area(rect)<minimumArea||aspect(rect)<1.12||aspect(rect)>2.35)continue;
    const l=vertical(rect[0],rect[1],rect[3]),r=vertical(rect[2],rect[1],rect[3]);
    if(l||r)candidates.push({bounds:rect,complete:l&&r});
   }
   if(checks>80000||candidates.length>1200)return [];
  }
  const k=k1+':'+k2,list=buckets.get(k)??[];list.push(e);buckets.set(k,list);
 }
 // An open border is only considered if a similar aligned neighboring border exists.
 function neighboring(a,b){const x=a.bounds,y=b.bounds,aa=area(x),ba=area(y);if(aa/ba<.72||aa/ba>1.39||intersection(x,y)>Math.min(aa,ba)*.05)return false;
  const w=x[2]-x[0],h=x[3]-x[1];
  return (Math.abs(x[1]-y[1])<h*.05&&Math.abs(x[3]-y[3])<h*.05&&Math.min(Math.abs(x[2]-y[0]),Math.abs(y[2]-x[0]))<w*.2)||(Math.abs(x[0]-y[0])<w*.05&&Math.abs(x[2]-y[2])<w*.05&&Math.min(Math.abs(x[3]-y[1]),Math.abs(y[3]-x[1]))<h*.2);
 }
 let accepted=candidates.filter(c=>c.complete||(area(c.bounds)>area(bounds)*.055&&candidates.some(d=>d!==c&&neighboring(c,d))));
 if(!accepted.length)return [];
 // Suppress a surrounding outer box when it genuinely encloses two large sibling frames.
 accepted=accepted.filter(c=>{
  const outerArea=area(c.bounds),inner=accepted.filter(a=>a!==c&&area(a.bounds)>outerArea*.28&&area(a.bounds)<outerArea*.64&&intersection(a.bounds,c.bounds)>.99*area(a.bounds)).slice(0,40);
  return !inner.some((a,i)=>inner.slice(i+1).some(b=>neighboring(a,b)));
 });
 if(!accepted.length)return [];
 accepted.sort((a,b)=>area(b.bounds)-area(a.bounds));
 const largest=area(accepted[0].bounds),kept=[];
 for(const c of accepted){
  if(area(c.bounds)<largest*.10)continue;
  if(kept.some(k=>intersection(k.bounds,c.bounds)>.35*Math.min(area(k.bounds),area(c.bounds))))continue;
  kept.push(c);if(kept.length===40)break;
 }
 // Left-to-right within rows, top-to-bottom for vertical stacks.
 kept.sort((a,b)=>{const A=a.bounds,B=b.bounds,ay=(A[1]+A[3])/2,by=(B[1]+B[3])/2;return Math.abs(ay-by)<Math.min(A[3]-A[1],B[3]-B[1])*.4?(A[0]-B[0]):by-ay});
 return kept.map((v,i)=>({name:'Лист '+(i+1),bounds:v.bounds,kind:v.complete?'frame':'probable'}));
}
