import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectLayouts,viewportCamera,viewportSpec} from '../cad/layouts.mjs';
import {geometry} from '../cad/geometry.mjs';
import {project} from '../cad/camera.mjs';
const p=(x,y)=>({x,y});
const line=(x,y,X,Y)=>({type:'LINE',layer:'0',startPoint:p(x,y),endPoint:p(X,Y)});
const v={type:'VIEWPORT',viewportId:2,status:2,viewportCenter:p(100,50),width:80,height:40,viewHeight:200,displayCenter:p(500,1000),targetPoint:p(10,20),viewDirection:{x:0,y:0,z:1},frozenLayerIds:['F']};
function makeDb(){return {tables:{LAYER:{entries:[{name:'0',handle:'A',colorIndex:7},{name:'frozen',handle:'F',colorIndex:2}]},BLOCK_RECORD:{entries:[
 {name:'*Model_Space',handle:'1',entities:[line(0,0,1000,2000)]},
 {name:'*Paper_Space0',handle:'2',entities:[line(0,0,200,100),v]},
 {name:'*Paper_Space',handle:'3',entities:[]}
 ]}},objects:{LAYOUT:[{layoutName:'Model',paperSpaceTableId:'1',tabOrder:0},{layoutName:'Sheet B',paperSpaceTableId:'3',tabOrder:2},{layoutName:'Sheet A',paperSpaceTableId:'2',tabOrder:1,minLimit:p(0,0),maxLimit:p(200,100)}]}}}
test('native layout tabs follow DWG tab order and never include the model twice',()=>{let db=makeDb(),m=geometry(db),l=collectLayouts(db,m);assert.deepEqual(l.map(x=>x.name),['Sheet A','Sheet B']);assert.deepEqual(l[0].bounds,[0,0,200,100]);assert.equal(l[0].groups.length,1);assert.equal(l[0].viewports.length,1);assert.deepEqual(l[0].viewports[0].frozen,['frozen']);assert.equal(l[1].empty,true);assert.equal(m.drawn,1)});
test('rectangular viewport maps model center and scale onto paper, including screen rotation',()=>{const spec=viewportSpec(v,new Map());for(let rotation=0;rotation<4;rotation++){let paper={width:400,height:300,scale:2,ox:100,oy:50,cx:0,cy:0,rotation},camera=viewportCamera(spec,paper,{ox:500,oy:1000});assert.deepEqual(project(510,1020,camera),project(100,50,paper));assert.equal(camera.scale,.4);let a=project(710,1020,camera),b=project(510,1020,camera);assert.ok(Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-80)<1e-8)}});
test('overall, disabled, twisted, nonrectangular and tilted viewports are excluded',()=>{assert.equal(viewportSpec({...v,viewportId:1},new Map()),null);assert.equal(viewportSpec({...v,statusBitFlags:131072},new Map()),null);assert.equal(viewportSpec({...v,viewTwistAngle:.1},new Map()),false);assert.equal(viewportSpec({...v,statusBitFlags:65536},new Map()),false);assert.equal(viewportSpec({...v,viewDirection:{x:1,y:0,z:1}},new Map()),false)});
test('paper geometry respects remaining global model budget without breaking model',()=>{let db=makeDb(),m=geometry(db);m.vertices=2000000;let l=collectLayouts(db,m);assert.equal(l[0].groups.length,0);assert.ok(l[0].warnings.some(w=>w.includes('бюджет')));assert.equal(l[0].viewports.length,1)});
