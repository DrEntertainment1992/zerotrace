import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectFrames} from '../cad/frames.mjs';
function rectangle(x,y,w,h,missing=false){
 return missing?[x,y,x+w,y,x+w,y+h,x,y+h,NaN,NaN]:[x,y,x+w,y,x+w,y+h,x,y+h,x,y,NaN,NaN]
}
function lines(x,y,w,h){return [x,y,x+w,y,NaN,NaN,x+w,y,x+w,y+h,NaN,NaN,x+w,y+h,x,y+h,NaN,NaN,x,y+h,x,y,NaN,NaN]}
const group=(...p)=>({fill:false,data:Float64Array.from(p.flat())});
test('CAD two adjacent sheets as closed polylines, ignores title-block cells',()=>{
 const groups=[group(rectangle(0,0,420,297),rectangle(430,0,420,297),rectangle(300,0,120,40),rectangle(315,5,20,10))];
 const frames=detectFrames(groups,[0,0,850,297]);assert.equal(frames.length,2);assert.deepEqual(frames.map(f=>f.bounds),[[0,0,420,297],[430,0,850,297]]);
});
test('CAD sheet built of separate lines and inner border',()=>{
 const frames=detectFrames([group(lines(0,0,420,297),lines(10,10,400,277))],[0,0,420,297]);assert.equal(frames.length,1);assert.deepEqual(frames[0].bounds,[0,0,420,297])
});
test('CAD neighboring three-sided rectangles are marked probable',()=>{
 const frames=detectFrames([group(rectangle(0,0,420,297,true),rectangle(430,0,420,297,true))],[0,0,850,297]);assert.equal(frames.length,2);assert.ok(frames.every(f=>f.kind==='probable'));
});
test('CAD single open frame does not pretend to be a detected page',()=>assert.deepEqual(detectFrames([group(rectangle(0,0,420,297,true))],[0,0,420,297]),[]));
test('CAD enclosing border does not hide two adjacent sheets',()=>{
 const frames=detectFrames([group(rectangle(-5,-5,860,307),rectangle(0,0,420,297),rectangle(430,0,420,297))],[-5,-5,855,302]);assert.equal(frames.length,2);
});
test('CAD portrait sheets ordered top-to-bottom, diagonal lines ignored',()=>{
 const frames=detectFrames([group(rectangle(0,0,297,420),rectangle(0,430,297,420),[0,0,297,420,NaN,NaN])],[0,0,297,850]);assert.deepEqual(frames.map(f=>f.bounds),[[0,430,297,850],[0,0,297,420]]);
});
