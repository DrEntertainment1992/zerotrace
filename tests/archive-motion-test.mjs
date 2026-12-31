import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createArchiveMotion} from '../archive-motion.js';
test('archive one-shot choreography, replay, cancellation and reduced motion',async()=>{
 const events=[];
 class FakeElement{
  animate(frames,options){
   let finish,reject;const finished=new Promise((res,rej)=>{finish=res;reject=rej});
   const animation={finished,finish,cancelled:false,cancel(){this.cancelled=true;reject(Error('cancelled'))}};
   events.push({frames,options,animation});return animation;
  }
 }
 let reduce=false;
 globalThis.Element=FakeElement;
 globalThis.matchMedia=()=>({matches:reduce});
 const el=new FakeElement(),motion=createArchiveMotion({querySelector:()=>el});
 const first=motion.play();assert.equal(events.length,5);
 assert.ok(events.every(e=>e.options.duration===720));
 const second=motion.play();await first;
 assert.ok(events.slice(0,5).every(e=>e.animation.cancelled));
 assert.equal(events.length,10);
 events.slice(5).forEach(e=>e.animation.finish());await second;
 motion.reveal(el);assert.equal(events.length,11);events.at(-1).animation.finish();
 reduce=true;await motion.play();motion.reveal(el);assert.equal(events.length,11);
 delete globalThis.Element;delete globalThis.matchMedia;
});
