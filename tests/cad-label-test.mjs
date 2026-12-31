import {test} from 'node:test';
import assert from 'node:assert/strict';
import {labelLayout,LABEL_REFERENCE_PX,sheetLabels} from '../cad/labels.mjs';
const m=(line,size)=>line.length*size*.5;
const legend=(x,y,text,h=1)=>({x,y,h,a:0,text,layer:'0',color:'#fff'});
const mode=(over={})=>({width:360,height:320,scale:1,cx:0,cy:0,ox:0,oy:0,visible:new Map([['0',true]]),...over});
test('CAD text size stays proportional at every zoom, including small labels',()=>{
 const labels=[legend(0,0,'Затвор',1),legend(0,0,'Насос',2),legend(0,0,'12',4)],copy=structuredClone(labels);
 for(const scale of [.05,.2,1,1.3,1.69,3.26,10,250,1000]){
  const r=labelLayout(labels,mode({scale}),(line,size)=>{assert.equal(size,LABEL_REFERENCE_PX);return m(line,size)});
  assert.equal(r.items.length,3);for(const a of r.items)assert.equal(a.size,a.t.h*scale);
  assert.equal(r.items[1].size/r.items[0].size,2);assert.equal(r.items[2].size/r.items[0].size,4);
 }
 assert.deepEqual(labels,copy);
});
test('Equal native heights always look equal, even inside crowded legends',()=>{
 const ts=[legend(0,0,'7.',1),legend(1,0,'Кран шаровой',1),legend(1,1,'Быстросъёмная муфта',1),legend(1,2,'Муфта компрессионная',1)];
 for(const scale of [1,2,3.26,4,8,16]){
  const r=labelLayout(ts,mode({scale}),m);assert.equal(r.items.length,4);assert(r.items.every(a=>a.size===scale));assert.equal(r.hidden,0);
 }
});
test('CAD pan, rotation and layers respected without changing text height',()=>{
 const t=[legend(-4,0,'a',1),legend(4,0,'b',1)];
 for(const rotation of [0,1,2,3]){
  assert.equal(labelLayout(t,mode({scale:4,rotation}),m).items.length,2);
  assert.equal(labelLayout(t,mode({scale:4,rotation}),m).items[0].size,4);
 }
 assert.equal(labelLayout(t,mode({visible:new Map([['0',false]])}),m).items.length,0);
 assert.equal(labelLayout(t,mode({cx:100000}),m).items.length,0);
});
test('Sheet labels respect sheet and layer boundaries',()=>{
 const a=legend(0,0,'full text',1),b=legend(5,5,'2',1),c=legend(100,50,'other sheet',1),d={...b,layer:'off'};
 assert.deepEqual(sheetLabels([a,b,c,d],[-1,-1,20,20],new Map([['off',false]])),[a,b]);
 assert.equal(sheetLabels([a,b,c,d],null,new Map()).length,4);
});
test('Numeric callout retains visual centre at all scales',()=>{
 const t={...legend(0,0,'12',4),align:'center',vertical:'middle'};
 for(const scale of [.5,1,3.26,12]){
  const a=labelLayout([t],mode({scale}),m).items[0];
  assert.equal(a.size,4*scale);assert.equal((a.box[0]+a.box[2])/2,180);assert.equal((a.box[1]+a.box[3])/2,160);
 }
});
test('Fitted-width text and vertical offset remain proportional to camera scale',()=>{
 const t={...legend(0,0,'a\nb',2),align:'center',vertical:'middle',fitWidth:6,lineHeight:1.5};
 const a=labelLayout([t],mode(),m).items[0];
 for(const scale of [1.3,3.26,8]){
  const b=labelLayout([t],mode({scale}),m).items[0];assert(Math.abs(a.widthFactor-b.widthFactor)<1e-12);assert(Math.abs(a.dy*scale-b.dy)<1e-12);
 }
});
test('CAD no longer caps or omits oversized visible text when zooming in',()=>{
 const t={...legend(0,0,'12',4),align:'center',vertical:'middle'};
 const a=labelLayout([t],mode({scale:1000}),m).items[0];assert.equal(a.size,4000);
});
