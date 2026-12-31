import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitCamera,project,unproject,screenBounds,initialRegion,hitRegion,dragRegion,regionBounds} from '../cad/camera.mjs';
import {labelLayout} from '../cad/labels.mjs';
const a={width:390,height:570,ox:425,oy:148.5,rotation:0,scale:1,cx:0,cy:0};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,`${x} != ${y}`);
test('iPhone fits both sheets separately, centered and fully within canvas',()=>{
 for(const b of [[0,0,420,297],[430,0,850,297]]){
  const c={...a,...fitCamera(b,a)},[x0,y0,x1,y1]=screenBounds(b,c);
  assert.ok(x0>=13.999&&x1<=a.width-13.999&&y0>=13.999&&y1<=a.height-13.999);
  near((x0+x1)/2,a.width/2);near((y0+y1)/2,a.height/2);
 }
});
test('rotation 90 and orientation preserve whole sheet and exact projected coordinates',()=>{
 const b=[430,0,850,297];
 for(const [w,h] of [[390,570],[570,390]])for(let turn=0;turn<4;turn++){
  const v={...a,width:w,height:h,rotation:turn},c={...v,...fitCamera(b,v)},r=screenBounds(b,c);
  assert.ok(r[0]>=13.999&&r[1]>=13.999&&r[2]<=w-13.999&&r[3]<=h-13.999);
  const p=project(545,100,c),q=unproject(p.x,p.y,c);near(q.x,545);near(q.y,100);
  const bb=regionBounds(r,c);bb.forEach((v,i)=>near(v,b[i]));
 }
});
test('quarter turn gives more scale for landscape sheet on portrait phone',()=>{
 const b=[0,0,420,297];assert.ok(fitCamera(b,{...a,rotation:1}).scale>fitCamera(b,a).scale)
});
test('moving and resizing frame with generous touch targets and minimum size',()=>{
 const r=initialRegion(390,570);const [x0,y0,x1,y1]=r;
 assert.equal(hitRegion(r,{x:x0+21,y:y0+10}),0);assert.equal(hitRegion(r,{x:x1-10,y:y1-10}),3);
 const moved=dragRegion(r,'move',18,12,390,570);near(moved[2]-moved[0],x1-x0);near(moved[3]-moved[1],y1-y0);
 const adjusted=dragRegion(r,0,1e4,1e4,390,570);assert.ok(adjusted[2]-adjusted[0]>=40&&adjusted[3]-adjusted[1]>=40);
 const edge=dragRegion(r,'move',1e5,-1e5,390,570);assert.ok(edge[2]<=380&&edge[1]>=10);
});
test('label position/rotation match rotated geometry',()=>{
 const c={...a,rotation:1,...fitCamera([0,0,420,297],{...a,rotation:1}),visible:new Map()};
 const r=labelLayout([{x:100,y:100,h:4,layer:'0',a:0,text:'Text'}],c,(l,s)=>l.length*s*.5);
 assert.equal(r.items.length,1);const p=project(100,100,c);near(r.items[0].x,p.x);near(r.items[0].y,p.y);near(r.items[0].angle,Math.PI/2)
});
