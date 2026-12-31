import {test} from 'node:test';
import assert from 'node:assert/strict';
import {labelLayout,MIN_LABEL_PX} from '../cad/labels.mjs';
const m=(line,size)=>line.length*size*.5;
const legend=(x,y,text,h=1)=>({x,y,h,a:0,text,layer:'0',color:'#fff'});
const mode=(over={})=>({width:360,height:320,scale:1,cx:0,cy:0,ox:0,oy:0,visible:new Map([['0',true]]),readable:true,...over});
test('CAD small labels now visible at 12 CSS pixels without changing source',()=>{
 const t=legend(0,0,'Затвор',1),copy=structuredClone(t);const r=labelLayout([t],mode(),m);
 assert.equal(r.items[0].size,MIN_LABEL_PX);assert.equal(r.items[0].expanded,true);assert.deepEqual(t,copy);
});
test('CAD exact mode keeps original size, including sub-3px labels',()=>{
 const r=labelLayout([legend(0,0,'abc',2)],mode({readable:false}),m);assert.equal(r.items[0].size,2);assert.equal(r.items[0].expanded,false);
});
test('CAD declutters only magnified labels, keeps readable native ones',()=>{
 const labels=[legend(0,0,'same',1),legend(0,0,'native',15),legend(1,0,'next',1)];
 const r=labelLayout(labels,mode(),m);assert.equal(r.items.length,1);assert.equal(r.items[0].t.text,'native');assert.equal(r.hidden,2);
});
test('CAD zoom reveals more labels, pan and layers respected',()=>{
 const t=[legend(-4,0,'a',1),legend(4,0,'b',1)];
 assert.equal(labelLayout(t,mode(),m).items.length,1);
 assert.equal(labelLayout(t,mode({scale:4}),m).items.length,2);
 assert.equal(labelLayout(t,mode({visible:new Map([['0',false]])}),m).items.length,0);
 assert.equal(labelLayout(t,mode({cx:100000}),m).items.length,0);
});

test('Reader chooses drawn text, but also finds a hidden label by its anchor',async()=>{
 const {hitLabel}=await import('../cad/labels.mjs');
 const a=legend(0,0,'long text',1),b=legend(-3,2,'hidden',1),r=labelLayout([a,b],mode(),m);
 assert.equal(hitLabel(r,{x:205,y:152}),a);assert.equal(hitLabel(r,{x:175,y:158}),b);
 assert.equal(hitLabel(r,{x:5,y:5}),null);
});
test('Reader shows all matching sheet text including hidden labels, without other sheets or layers',async()=>{
 const {sheetLabels}=await import('../cad/labels.mjs');
 const a=legend(0,0,'full text',1),b=legend(5,5,'2',1),c=legend(100,50,'other sheet',1),d={...b,layer:'off'};
 assert.deepEqual(sheetLabels([a,b,c,d],[-1,-1,20,20],new Map([['off',false]])),[a,b]);
 assert.equal(sheetLabels([a,b,c,d],null,new Map()).length,4);
});

test('Numeric callout keeps original size with its visual centre anchored',()=>{
 const t={...legend(0,0,'12',4),align:'center',vertical:'middle'},r=labelLayout([t],mode(),m),a=r.items[0];
 assert.equal(a.size,4);assert.equal(a.expanded,false);assert.equal((a.box[0]+a.box[2])/2,180);assert.equal((a.box[1]+a.box[3])/2,160);
});
test('No enlargement past the sheet edge; original text remains',()=>{
 const t=legend(40,0,'A long line',1),r=labelLayout([t],mode({clip:[100,100,250,220],preserveNative:true}),m);
 assert.equal(r.items[0].size,1);assert.equal(r.items[0].t.text,'A long line');
});
test('Conflicting amplified labels fall back to source size, rather than disappear',()=>{
 const ts=[legend(0,0,'words',1),legend(0,0,'native',15),legend(1,0,'another',1)];
 const r=labelLayout(ts,mode({preserveNative:true}),m);assert.equal(r.items.length,3);assert.equal(r.hidden,0);assert.equal(r.items.find(a=>a.t===ts[0]).size,1);
});
