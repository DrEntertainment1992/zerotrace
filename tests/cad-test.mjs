import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {geometry} from '../cad/geometry.mjs';
import {decode,validateInput} from '../cad/decode.mjs';
const p=(x,y)=>({x,y});
const e=(type,props={})=>({type,layer:'0',isVisible:true,colorIndex:256,...props});
const db=(entities,blocks=[],layers=[{name:'0',colorIndex:7}])=>({entities,tables:{BLOCK_RECORD:{entries:[{name:'*Model_Space',entities},...blocks]},LAYER:{entries:layers}}});
test('CAD line exact coordinates and bounds',()=>{let g=geometry(db([e('LINE',{startPoint:p(10,20),endPoint:p(50,60)})]));assert.deepEqual(g.bounds,[10,20,50,60]);assert.deepEqual([...g.groups[0].data],[10,20,50,60,NaN,NaN])});
test('CAD sampled circle, bulge and closed polyline',()=>{let g=geometry(db([e('CIRCLE',{center:p(0,0),radius:10}),e('LWPOLYLINE',{flag:1,vertices:[{...p(0,0),bulge:1},p(20,0),p(20,20)]})]));assert.equal(g.drawn,2);assert.ok(g.vertices>100);assert.deepEqual(g.bounds,[-10,-10,20,20])});
test('CAD layer state retained, paper space excluded',()=>{let g=geometry(db([e('LINE',{layer:'walls',startPoint:p(0,0),endPoint:p(1,1)})],[{name:'*Paper_Space',entities:[e('LINE',{startPoint:p(100,100),endPoint:p(200,200)})]}],[{name:'walls',off:true,colorIndex:1}]));assert.equal(g.drawn,1);assert.equal(g.layers[0].visible,false);assert.equal(g.groups[0].layer,'walls');assert.deepEqual(g.bounds,[0,0,1,1])});
test('CAD block rotation/scale/base point and line',()=>{const block={name:'chair',basePoint:p(2,3),entities:[e('LINE',{startPoint:p(2,3),endPoint:p(4,3)})]};let g=geometry(db([e('INSERT',{name:'chair',insertionPoint:p(10,15),rotation:Math.PI/2,xScale:2,yScale:2})],[block]));assert.deepEqual(g.bounds.map(x=>Math.round(x)),[10,15,10,19])});
test('CAD cyclic block explicitly skipped',()=>{let g=geometry(db([e('INSERT',{name:'loop',insertionPoint:p(1,1)}),e('LINE',{startPoint:p(0,0),endPoint:p(1,1)})],[{name:'loop',entities:[e('INSERT',{name:'loop',insertionPoint:p(1,1)})]}]));assert.ok(g.warnings.some(w=>w.type.includes('циклический')));assert.equal(g.drawn,1)});
test('CAD refuses missing, huge, unsupported and nonfinite geometry',()=>{assert.throws(()=>geometry(db([e('3DSOLID')])),/геометрии/);assert.throws(()=>geometry(db([e('LINE',{startPoint:p(0,Infinity),endPoint:p(1,1)})])),/геометрии/);assert.throws(()=>validateInput(new Uint8Array(100)),/DWG/);assert.throws(()=>validateInput(new Uint8Array(11*1024**2)),/размер/i)});
test('CAD reports unsupported instead of silently claiming full display',()=>{const g=geometry(db([e('LINE',{startPoint:p(0,0),endPoint:p(1,1)}),e('3DSOLID')]));assert.equal(g.warnings[0].type,'3DSOLID');assert.equal(g.warnings[0].count,1)});
test('CAD verified 64–192 MiB WASM binary and malformed DWG rejected',async()=>{const b=gunzipSync(await fs.readFile(new URL('../cad/vendor/libredwg-limited.wasm.gz',import.meta.url)));assert.equal(createHash('sha256').update(b).digest('hex'),'85757a52490d1eefe42bded54a0d3626ee75dbf6f7339a82bb3b0a54e72292f5');const fake=new Uint8Array(100);fake.set(new TextEncoder().encode('AC1032'));await assert.rejects(decode(fake,b),/DWG|memory|Aborted|read/i)});

test('CAD TEXT uses the stored alignment point for centred callouts',()=>{
 const g=geometry(db([e('CIRCLE',{center:p(20,30),radius:3}),e('TEXT',{startPoint:p(18,28),endPoint:p(20,30),halign:1,valign:2,textHeight:2,text:'12',rotation:0})]));
 assert.deepEqual([g.texts[0].x,g.texts[0].y,g.texts[0].align,g.texts[0].vertical],[20,30,'center','middle']);
});
test('CAD MTEXT honours attachment and direction instead of using a left baseline',()=>{
 const g=geometry(db([e('MTEXT',{insertionPoint:p(1,2),direction:p(0,1),attachmentPoint:9,textHeight:2,text:'Title\\PSecond'})]));
 assert.equal(g.texts[0].a,Math.PI/2);assert.equal(g.texts[0].align,'right');assert.equal(g.texts[0].vertical,'bottom');assert.equal(g.texts[0].text,'Title\nSecond');
});
test('CAD centred label rotates with inserted annotation block',()=>{
 const b={name:'tag',basePoint:p(0,0),entities:[e('TEXT',{startPoint:p(4,4),endPoint:p(5,5),halign:4,valign:0,textHeight:1,text:'7',rotation:0})]};
 const g=geometry(db([e('INSERT',{name:'tag',insertionPoint:p(10,20),rotation:Math.PI/2,xScale:2,yScale:2})],[b]));
 assert.deepEqual([Math.round(g.texts[0].x),Math.round(g.texts[0].y),g.texts[0].h,g.texts[0].align,g.texts[0].vertical],[0,30,2,'center','middle']);
});

test('CAD identical input limits for mobile, desktop, worker and decoder',async()=>{
 const {MAX_DWG_BYTES,MIN_DWG_BYTES,isDwgSizeAllowed}=await import('../cad/limits.mjs');
 assert.equal(MAX_DWG_BYTES,10*1024**2);assert.equal(MIN_DWG_BYTES,24);
 for(const size of [24,5*1024**2+1,8*1024**2,MAX_DWG_BYTES]){
  assert.equal(isDwgSizeAllowed(size),true);
  const bytes=new Uint8Array(size);bytes.set(new TextEncoder().encode('AC1032'));
  assert.equal(validateInput(bytes),'AC1032');
 }
 for(const size of [0,23,MAX_DWG_BYTES+1,Infinity,NaN])assert.equal(isDwgSizeAllowed(size),false);
 assert.throws(()=>validateInput(new Uint8Array(MAX_DWG_BYTES+1)),/размер/i);
});

test('CAD expanded object limits show actual counts, not a misleading single number',async()=>{
 const {MAX_DWG_ENTITIES,MAX_DWG_OBJECTS,validateNativeCounts}=await import('../cad/limits.mjs');
 assert.equal(MAX_DWG_ENTITIES,200000);assert.equal(MAX_DWG_OBJECTS,250000);
 assert.doesNotThrow(()=>validateNativeCounts(100000,180000));
 assert.doesNotThrow(()=>validateNativeCounts(177208,181790));
 assert.doesNotThrow(()=>validateNativeCounts(MAX_DWG_ENTITIES,MAX_DWG_OBJECTS));
 assert.throws(()=>validateNativeCounts(200001,200001),/200[\s\u00a0]001/);
 assert.throws(()=>validateNativeCounts(100000,250001),/250[\s\u00a0]001/);
 assert.throws(()=>validateNativeCounts(NaN,100),/количество/);
});
test('CAD geometry expands 150000 lines without the old 250000 vertex ceiling',()=>{
 const lines=Array.from({length:150000},(_,i)=>e('LINE',{startPoint:p(i%500,Math.floor(i/500)),endPoint:p(i%500+.5,Math.floor(i/500)+.5)}));
 const g=geometry(db(lines));assert.equal(g.drawn,150000);assert.equal(g.vertices,300000);
 assert.equal(g.groups.reduce((n,g)=>n+g.data.length,0),900000);
 assert.deepEqual(g.bounds,[0,0,499.5,299.5]);
});

test('CAD packed complete paths preserve all coordinates and bounds across chunk boundaries',async()=>{
 const {PackedGeometry,CHUNK_PAIRS,geometryBoundsInclude}=await import('../cad/packed.mjs');
 const pg=new PackedGeometry(),attrs={layer:'0',color:'#fff',fill:false};
 const count=CHUNK_PAIRS+17;
 for(let i=0;i<count;i++){
  const {chunk,start}=pg.reserve('test',attrs,2);
  chunk.data.set([i,0,i+.5,1,NaN,NaN],start);geometryBoundsInclude(chunk.bounds,i,0);geometryBoundsInclude(chunk.bounds,i+.5,1);
 }
 const groups=pg.finish();assert(groups.length>1);assert.equal(groups.reduce((n,g)=>n+g.data.length,0),count*6);
 let i=0;
 for(const g of groups){assert.equal(g.bounds[0],i);for(let n=0;n<g.data.length;n+=6){assert.deepEqual([...g.data.subarray(n,n+6)],[i,0,i+.5,1,NaN,NaN]);i++}assert.equal(g.bounds[2],i-.5)}
 assert.equal(i,count);
});
test('CAD expanded dense geometry retains over 500000 exact vertices',()=>{
 const block={name:'detail',basePoint:p(0,0),entities:[e('CIRCLE',{center:p(1,1),radius:1})]};
 const entries=Array.from({length:12000},(_,i)=>e('INSERT',{name:'detail',insertionPoint:p(i%200,Math.floor(i/200)*3)}));
 const g=geometry(db(entries,[block]));assert.equal(g.drawn,12000);assert.equal(g.vertices,12000*97);assert.equal(g.groups.reduce((n,g)=>n+g.data.length,0),12000*98*2);
 assert.deepEqual(g.bounds,[0,0,201,179]);
});
test('CAD expanded budgets still reject oversized geometry and buffer allocation',async()=>{
 const {MAX_DWG_VERTICES}=await import('../cad/limits.mjs');
 const {PackedGeometry,MAX_PACKED_BYTES}=await import('../cad/packed.mjs');
 assert.equal(MAX_DWG_VERTICES,2000000);
 const pg=new PackedGeometry();pg.allocate(MAX_PACKED_BYTES);
 assert.throws(()=>pg.allocate(1),/памяти/);
 const block={name:'detail',basePoint:p(0,0),entities:[e('CIRCLE',{center:p(1,1),radius:1})]};
 const entries=Array.from({length:Math.floor(MAX_DWG_VERTICES/97)+1},(_,i)=>e('INSERT',{name:'detail',insertionPoint:p(i%200,Math.floor(i/200)*3)}));
 assert.throws(()=>geometry(db(entries,[block])),/предел геометрии/);
});

test('CAD leaf instancing preserves the same placed geometry and inherited layer/color',()=>{
 const children=Array.from({length:40},(_,i)=>e('LINE',{colorIndex:0,startPoint:p(i,0),endPoint:p(i,2)}));
 const b={name:'repeat',basePoint:p(2,1),entities:children};
 const inserts=[e('INSERT',{name:'repeat',layer:'walls',colorIndex:1,insertionPoint:p(30,40),rotation:Math.PI/2,xScale:2,yScale:2}),e('INSERT',{name:'repeat',layer:'walls',colorIndex:1,insertionPoint:p(100,50),xScale:-1,yScale:1}),e('INSERT',{name:'repeat',layer:'walls',colorIndex:2,insertionPoint:p(50,60)})];
 const d=db(inserts,[b],[{name:'walls',colorIndex:7}]),flat=geometry(d),inst=geometry(d,{instanced:true});
 assert.equal(inst.templates.length,2);assert.equal(inst.instances.length,3);assert.equal(inst.drawn,flat.drawn);assert.equal(inst.virtualVertices,flat.vertices);assert.equal(inst.vertices,160);
 const lines=(groups,m=[1,0,0,1,0,0])=>groups.flatMap(g=>{const out=[];for(let i=0;i<g.data.length;i+=6){const [x,y,a,b]=g.data.subarray(i,i+4);const q=(x,y)=>[Math.round((m[0]*x+m[2]*y+m[4])*1e6),Math.round((m[1]*x+m[3]*y+m[5])*1e6)];out.push(JSON.stringify([g.layer,g.color,q(x,y),q(a,b)]))}return out});
 assert.deepEqual(inst.instances.flatMap(i=>lines(inst.templates[i.template].groups,i.m)).sort(),lines(flat.groups).sort());
});
test('CAD repeated dense leaf block stores one template rather than millions of copies',async()=>{
 const {shouldInstance,uniformScale}=await import('../cad/instances.mjs');
 const block={name:'detail',basePoint:p(0,0),entities:Array.from({length:1000},(_,i)=>e('LINE',{startPoint:p(i,0),endPoint:p(i,1)}))};
 const entities=Array.from({length:1500},(_,i)=>e('INSERT',{name:'detail',insertionPoint:p(i*2,0)})),d=db(entities,[block]);
 assert.equal(shouldInstance(d),true);const g=geometry(d,{instanced:true});assert.equal(g.templates.length,1);assert.equal(g.instances.length,1500);assert.equal(g.vertices,2000);assert.equal(g.virtualVertices,3000000);assert.equal(g.drawn,1500000);
 assert.equal(uniformScale([0,2,-2,0,0,0]),2);assert.equal(uniformScale([2,0,0,3,0,0]),0);
});
test('CAD text and nested block references retain ordinary expansion',()=>{
 const b={name:'labelled',basePoint:p(0,0),entities:[...Array.from({length:32},(_,i)=>e('LINE',{startPoint:p(i,0),endPoint:p(i,1)})),e('TEXT',{startPoint:p(1,2),textHeight:2,text:'label'})]};
 const g=geometry(db([e('INSERT',{name:'labelled',insertionPoint:p(10,20)})],[b]),{instanced:true});assert.equal(g.instances.length,0);assert.equal(g.texts.length,1);assert.deepEqual([g.texts[0].x,g.texts[0].y],[11,22]);
});
