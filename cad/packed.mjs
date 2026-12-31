// Fixed-size chunks of complete paths; no boxed coordinates or final whole-drawing copy.
export const CHUNK_PAIRS=16384;
export const MAX_PACKED_BYTES=80*1024**2;
export class PackedGeometry{
 constructor(){this.styles=new Map();this.bytes=0}
 reserve(key,attrs,points){
  const needed=(points+1)*2; // include NaN separator
  let chunks=this.styles.get(key);
  if(!chunks){chunks=[];this.styles.set(key,chunks)}
  let c=chunks.at(-1),start=c?.used??0;
  if(!c||start+needed>2*CHUNK_PAIRS){
   const capacity=Math.max(needed,32);
   this.allocate(capacity*8);
   c={...attrs,data:new Float64Array(capacity),used:0,bounds:[Infinity,Infinity,-Infinity,-Infinity]};
   chunks.push(c);start=0;
  }
  if(start+needed>c.data.length){
   const capacity=Math.max(start+needed,Math.min(2*CHUNK_PAIRS,c.data.length*2));
   this.allocate((capacity-c.data.length)*8);
   const next=new Float64Array(capacity);next.set(c.data.subarray(0,c.used));c.data=next;
  }
  c.used=start+needed;
  return {chunk:c,start};
 }
 allocate(extra){
  if(this.bytes+extra>MAX_PACKED_BYTES)throw Error('Превышен бюджет памяти геометрии, разделите чертёж');
  this.bytes+=extra;
 }
 finish(){
  return [...this.styles.values()].flatMap(chunks=>chunks.map(({used,data,...attrs})=>({...attrs,data:data.subarray(0,used)})));
 }
}
export function geometryBoundsInclude(bounds,x,y){
 bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
 bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
}
