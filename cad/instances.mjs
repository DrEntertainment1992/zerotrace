// Repeated leaf blocks are shareable only if they contain no text or nested references.
const supported=new Set(['LINE','CIRCLE','ARC','ELLIPSE','LWPOLYLINE','POLYLINE2D','POLYLINE3D','SPLINE','HATCH','POINT','SOLID','3DFACE']);
export const MAX_INSTANCES=50000;
export const MAX_TEMPLATES=600;
export function isTemplateBlock(block){return Array.isArray(block?.entities)&&block.entities.length>=32&&block.entities.every(e=>supported.has(e?.type))}
export function transformBounds(b,m){
 const [x0,y0,x1,y1]=b,[a,c,d,e,x,y]=m;
 let out=[Infinity,Infinity,-Infinity,-Infinity];
 for(const p of [[x0,y0],[x1,y0],[x0,y1],[x1,y1]]){
  const u=a*p[0]+d*p[1]+x,v=c*p[0]+e*p[1]+y;
  out[0]=Math.min(out[0],u);out[1]=Math.min(out[1],v);out[2]=Math.max(out[2],u);out[3]=Math.max(out[3],v);
 }
 return out;
}
export function shouldInstance(db){
 const blocks=db.tables?.BLOCK_RECORD?.entries??[],leaf=new Map(blocks.filter(isTemplateBlock).map(b=>[String(b.name).toLowerCase(),b.entities.length]));let estimate=0;
 for(const b of blocks)for(const e of b.entities??[]){if(e.type==='INSERT'){estimate+=(leaf.get(String(e.name??'').toLowerCase())??0)*(e.rowCount||1)*(e.columnCount||1);if(estimate>=350000)return true}}
 return false;
}
export function uniformScale(m){
 const [a,b,c,d]=m,x=Math.hypot(a,b),y=Math.hypot(c,d);
 return x>0&&Math.abs(x-y)<=Math.max(x,y)*1e-8&&Math.abs(a*c+b*d)<=x*y*1e-8?x:0;
}
