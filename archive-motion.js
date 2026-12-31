// One-shot visual feedback only. Never delays parsing, extraction, or download.
export function createArchiveMotion(root){
 let active=[],revealAnimation=null,epoch=0;
 const sheet=root.querySelector('.archive-sheet'),front=root.querySelector('.folder-front'),halo=root.querySelector('.archive-halo'),back=root.querySelector('.folder-back');
 const enabled=()=>typeof Element.prototype.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 function cancel(){epoch++;for(const a of active)try{a.cancel()}catch{}active=[];try{revealAnimation?.cancel()}catch{}revealAnimation=null}
 async function play(){
  cancel();
  if(!enabled())return;
  const id=epoch;
  // When reopening from the system picker, WebKit can return before the
  // newly unhidden stage has painted. Give it a frame before starting.
  if(typeof requestAnimationFrame==='function')await new Promise(resolve=>{
   const timeout=setTimeout(resolve,80);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timeout);resolve()}));
  });
  if(id!==epoch)return;
  const add=(element,frames,options)=>{try{active.push(element.animate(frames,options))}catch{}};
  const timing={duration:720,easing:'cubic-bezier(.22,.74,.28,1)',fill:'none'};
  add(sheet,[
   {transform:'translate(40px,-96px) rotate(24deg) scale(.8)',opacity:0,offset:0},
   {transform:'translate(12px,-56px) rotate(8deg) scale(1.05)',opacity:1,offset:.34},
   {transform:'translate(6px,9px) rotate(-5deg) scale(.96)',opacity:1,offset:.76},
   {transform:'translate(9px,-28px) rotate(9deg)',opacity:1,offset:1}
  ],timing);
  add(front,[
   {transform:'translateY(35px) rotateX(-20deg) rotate(3deg)'},
   {transform:'translateY(44px) rotateX(-38deg) rotate(1deg)',offset:.42},
   {transform:'translateY(35px) rotateX(-12deg) rotate(3deg) scale(1.035)',offset:.78},
   {transform:'translateY(35px) rotateX(-20deg) rotate(3deg)'}
  ],timing);
  add(back,[{transform:'translateY(12px) rotate(-6deg)'},{transform:'translateY(9px) rotate(-3deg)',offset:.62},{transform:'translateY(12px) rotate(-6deg)'}],timing);
  add(halo,[{opacity:.55,transform:'scale(.86)'},{opacity:1,transform:'scale(1.18)',offset:.78},{opacity:.8,transform:'scale(1)'}],timing);
  const ring=root.querySelector('.archive-pulse');
  add(ring,[{opacity:0,transform:'translate(-50%,-50%) scale(.7)'},{opacity:0,offset:.53},{opacity:.7,transform:'translate(-50%,-50%) scale(.85)',offset:.65},{opacity:0,transform:'translate(-50%,-50%) scale(1.55)'}],timing);
  let guard;
  const completed=Promise.allSettled(active.map(a=>a.finished));
  await Promise.race([completed,new Promise(resolve=>{guard=setTimeout(resolve,1000)})]);
  clearTimeout(guard);
  if(id===epoch){for(const a of active)try{a.cancel()}catch{}active=[]}
 }
 function reveal(panel){
  if(enabled())try{revealAnimation?.cancel();const a=panel.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:280,easing:'ease-out'});revealAnimation=a;a.finished.catch(()=>{}).then(()=>{if(revealAnimation===a)revealAnimation=null})}catch{}
 }
 return {play,cancel,reveal};
}
