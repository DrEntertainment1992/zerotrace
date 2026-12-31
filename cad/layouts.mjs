// SPDX-License-Identifier: GPL-3.0-only
// Paper-space preview for rectangular, orthographic top-view viewports only.
// Model geometry is shared, not expanded again for each viewport.
import {geometry} from './geometry.mjs?v=01213';
import {MAX_DWG_VERTICES,MAX_DWG_TEXT} from './limits.mjs?v=01212';
import {MAX_PACKED_BYTES} from './packed.mjs?v=01210';
import {project,relativePoint,screenBounds} from './camera.mjs?v=0124';
const finite=x=>Number.isFinite(x)&&Math.abs(x)<=1e13;
const pt=p=>p&&finite(p.x)&&finite(p.y);
const validBounds=b=>b?.length===4&&b.every(finite)&&b[2]>b[0]&&b[3]>b[1];
const handle=x=>String(x??'').toUpperCase();
const bytes=g=>[...g.groups,...g.templates.flatMap(t=>t.groups)].reduce((n,g)=>n+g.data.buffer.byteLength,0);
export function viewportSpec(e,layers){
 if(!Number.isInteger(e.viewportId)||e.viewportId<=1||!Number.isFinite(e.status)||e.status<=0||((e.statusBitFlags??0)&131072))return null;
 const p=e.viewportCenter,d=e.viewDirection,t=e.targetPoint,c=e.displayCenter,flags=e.statusBitFlags??0;
 if(!pt(p)||!pt(c)||!pt(t)||!pt(d)||!finite(d.z)||Math.abs(d.x)+Math.abs(d.y)>1e-8||d.z<=0||
    ![e.width,e.height,e.viewHeight].every(v=>finite(v)&&v>0)||(flags&(1|2|4|65536))||e.clippingBoundaryId||Math.abs(e.viewTwistAngle??0)>1e-8)
  return false;
 const bounds=[p.x-e.width/2,p.y-e.height/2,p.x+e.width/2,p.y+e.height/2],ratio=e.height/e.viewHeight;
 if(!validBounds(bounds)||!Number.isFinite(ratio)||ratio<=0||!pt({x:c.x+t.x,y:c.y+t.y}))return false;
 return {bounds,center:[p.x,p.y],modelCenter:[c.x+t.x,c.y+t.y],ratio,frozen:[...new Set((e.frozenLayerIds??[]).map(id=>layers.get(handle(id))).filter(Boolean))]};
}
export function collectLayouts(db,model){
 const blocks=(db.tables?.BLOCK_RECORD?.entries??[]).filter(b=>/^\*paper_space\d*$/i.test(b.name)),byId=new Map(blocks.map(b=>[handle(b.handle),b]));
 const layers=new Map((db.tables?.LAYER?.entries??[]).map(l=>[handle(l.handle),String(l.name).slice(0,240)]));
 const records=(db.objects?.LAYOUT??[]).filter(l=>byId.has(handle(l.paperSpaceTableId))).sort((a,b)=>(a.tabOrder??0)-(b.tabOrder??0));
 const seen=new Set(),out=[];
 let remaining=Math.min(100000,MAX_DWG_VERTICES-model.vertices),memory=Math.min(8*1024**2,MAX_PACKED_BYTES-bytes(model)),textLeft=Math.min(5000,MAX_DWG_TEXT-model.texts.length);
 for(const l of records.slice(0,50)){
  const key=handle(l.paperSpaceTableId);if(seen.has(key))continue;seen.add(key);
  const block=byId.get(key),entities=block.entities??[],viewports=[],warnings=[];
  const views=entities.filter(e=>e.type==='VIEWPORT');
  for(const e of views.slice(0,16)){const v=viewportSpec(e,layers);if(v===false)warnings.push('Сложный видовой экран не поддерживается');else if(v)viewports.push(v)}
  if(views.length>16)warnings.push('Часть видовых экранов пропущена');
  const paper=entities.filter(e=>e.type!=='VIEWPORT');let g=null;
  if(paper.length){
   if(remaining>0&&memory>0&&textLeft>0)try{
    g=geometry(db,{model:paper,maxVertices:remaining,maxPackedBytes:memory,maxVisits:100000,maxText:textLeft});
    remaining-=g.vertices;memory-=bytes(g);textLeft-=g.texts.length;
    for(const w of g.warnings)warnings.push(w.type+' — '+w.count);
   }catch(e){warnings.push('Часть геометрии листа не поддерживается: '+e.message)}
   else warnings.push('Достигнут общий бюджет геометрии листов');
  }
  const b=[l.minLimit?.x,l.minLimit?.y,l.maxLimit?.x,l.maxLimit?.y];
  let bounds=validBounds(b)?b:null;
  for(const a of [g?.bounds,...viewports.map(v=>v.bounds)])if(validBounds(a)){if(!bounds)bounds=[...a];else bounds=[Math.min(bounds[0],a[0]),Math.min(bounds[1],a[1]),Math.max(bounds[2],a[2]),Math.max(bounds[3],a[3])]}
  // Standard empty layouts are still represented and explicitly identified.
  out.push({name:String(l.layoutName||'Лист '+(out.length+1)).slice(0,100),bounds:bounds??[0,0,297,210],groups:g?.groups??[],texts:g?.texts??[],viewports,warnings:[...new Set(warnings)],empty:!g&&!viewports.length&&!warnings.length});
 }
 return out;
}
export function viewportCamera(v,paper,model){
 const center=project(...v.center,paper),scale=paper.scale*v.ratio,mid=relativePoint(...v.modelCenter,model.ox,model.oy,paper.rotation);
 if(!Number.isFinite(scale)||scale<=0)return null;
 return {...paper,ox:model.ox,oy:model.oy,scale,cx:center.x-paper.width/2-mid.x*scale,cy:center.y-paper.height/2-mid.y*scale,clip:screenBounds(v.bounds,paper)};
}
