import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dominantBounds} from '../cad/focus.mjs';
import {fitCamera,screenBounds} from '../cad/camera.mjs';
import {geometry} from '../cad/geometry.mjs';
const line=(x,y,X,Y,layer='0')=>({type:'LINE',layer,startPoint:{x,y},endPoint:{x:X,y:Y}});
function data(entities){return geometry({entities,tables:{LAYER:{entries:[{name:'0',colorIndex:7},{name:'off',colorIndex:1,off:true}]}}})}
const cluster=(x=0,y=0)=>Array.from({length:400},(_,i)=>line(x+(i%20)*5,y+Math.floor(i/20)*5,x+(i%20)*5+3,y+Math.floor(i/20)*5+3));
test('auto focus fits dense drawing even with very remote objects; geometry is untouched',()=>{
 const d=data([...cluster(1000,2000),line(1e8,1e8,1e8+100,1e8+100),line(-1e8,0,-1e8+50,0)]);
 const before=JSON.stringify(d.bounds),f=dominantBounds(d);
 assert.ok(f&&f.ratio>100000&&f.coverage>.98);assert.equal(d.drawn,402);assert.equal(JSON.stringify(d.bounds),before);
 const camera={width:380,height:280,ox:1050,oy:2050,rotation:0};Object.assign(camera,fitCamera(f.bounds,camera));
 const main=screenBounds([1000,2000,1100,2100],camera);
 assert.ok(main[0]>0&&main[1]>0&&main[2]<380&&main[3]<280);
 assert.ok(main[3]-main[1]>200);
});
test('two similarly populated distant sheets remain visible in normal whole-model fit',()=>{assert.equal(dominantBounds(data([...cluster(),...cluster(100000,100000)])),null)});
test('ordinary drawings don’t get a second focus mode',()=>assert.equal(dominantBounds(data(cluster())),null));
test('hidden remote layers do not dominate auto focus; full model bounds remain intact',()=>{const d=data([...cluster(),line(1e10,0,1e10+20,0,'off')]);assert.ok(dominantBounds(d)?.ratio>1e6);assert.ok(d.bounds[2]>1e10)});
test('instanced placements participate without expanding shared geometry',()=>{const d={bounds:[0,0,1e7,1e7],groups:[],texts:[],layers:[],instances:Array.from({length:100},(_,i)=>({bounds:[i,0,i+5,10]}))};d.instances.push({bounds:[1e7-5,1e7-5,1e7,1e7]});assert.ok(dominantBounds(d)?.coverage>.98);assert.equal(d.instances.length,101)});
test('small sparse drawings preserve whole extent rather than guessing',()=>{const d=data([line(0,0,100,100),line(1e8,1e8,1e8+20,1e8+20)]);assert.equal(dominantBounds(d),null)});
