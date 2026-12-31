import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCapture} from '../capture.js';

test('six tools use the same capture markup, assets, and stage size',()=>{
 const files=['convert.html','merge.html','pdf-edit.html','archive.html','cad.html','video-edit.html'];
 const visuals=files.map(file=>{
  const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.match(html,/capture\.css\?v=0155/);
  assert.match(html,/class="stage capture-stage"/);
  assert.doesNotMatch(html,/class="archive-art"|class="cad-blueprint"/);
  return html.match(/<div class="capture" id="capture"[^>]*>.*?<div class="capture-fx"><\/div><\/div>/s)[0].replace(' aria-hidden="true"','');
 });
 assert.ok(visuals.every(v=>v===visuals[0]));
});
test('shared loading stage is empty, filled, reset, and skips motion when requested',async()=>{
 class Node{
  constructor(){this.children=[];this.hidden=false;this.className='';this.animations=[];this.classList={add:()=>{},remove:()=>{}}}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(){this.children=[]}
  setAttribute(){}
  getAnimations(){return this.animations}
  remove(){}
  animate(frames,options){let resolve,reject;const finished=new Promise((r,j)=>{resolve=r;reject=j});const a={finished,resolve,cancel:()=>reject(Error('cancelled')),options};this.animations.push(a);return a}
 }
 const stack=new Node(),fx=new Node(),plus=new Node(),root={querySelector:s=>({'.capture-stack':stack,'.capture-fx':fx,'.capture-plus':plus}[s])};
 let reduce=true;globalThis.Element=Node;globalThis.matchMedia=()=>({matches:reduce});globalThis.document={createElement:()=>new Node(),createElementNS:()=>new Node()};
 try{
  const c=createCapture(root);c.show([]);assert.equal(stack.children.length,0);assert.equal(plus.hidden,false);
  await c.play([{type:'DWG'}]);assert.equal(plus.hidden,true);assert.equal(stack.children[0].children[1].textContent,'DWG');assert.equal(stack.children[0].animations.length,0);
  c.show([{type:'PNG'},{type:'JPEG'},{type:'PDF'},{type:'ZIP'}]);assert.deepEqual(stack.children.map(n=>n.children[1].textContent),['JPEG','PDF','ZIP']);
  reduce=false;const work=c.play([{type:'ZIP'}]);assert.equal(stack.children[0].animations[0].options.duration,640);
  c.show([]);await work;assert.equal(plus.hidden,false);assert.equal(stack.children.length,0);assert.equal(fx.children.length,0);
 }finally{delete globalThis.Element;delete globalThis.matchMedia;delete globalThis.document}
});
