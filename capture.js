// Glass Capture: bounded, visual-only feedback. No processing or network I/O.
const positions=[
 'translate(-50%, -50%) rotate(-7deg) scale(1)',
 'translate(calc(-50% + 15px), calc(-50% - 7px)) rotate(10deg) scale(.96)',
 'translate(calc(-50% - 14px), calc(-50% - 12px)) rotate(-17deg) scale(.91)'
];
const icons={image:'M8 11h32v26H8z M8 32l11-12 8 8 6-7 7 11 M17 18h.1',doc:'M14 5h14l8 8v30H14z M28 5v10h8 M20 23h10m-10 7h8',audio:'M8 20v8m8-14v20m8-24v28m8-21v14m8-9v4',archive:'M8 8h32v8H8z M11 16v24h26V16m-17 8h8',cad:'M7 8h34v32H7z M18 8v32 M18 24h23 M27 24v16 M7 31h11'};
function icon(t){return /^(PNG|JPEG|HEIC|WebP|GIF|AVIF|TIFF|SVG|ICO|BMP)$/.test(t)?icons.image:/^(MP3|WAV|OGG|M4A)$/.test(t)?icons.audio:t==='ZIP'?icons.archive:t==='DWG'?icons.cad:icons.doc}
const ns='http://www.w3.org/2000/svg';
function sheet(t,slot){const d=document.createElement('span');d.className='capture-sheet capture-slot-'+slot;const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 48 48');const path=document.createElementNS(ns,'path');path.setAttribute('d',icon(t));svg.append(path);const text=document.createElement('strong');text.textContent=t||'?';d.append(svg,text);return d}
export function createCapture(root){
 const stack=root.querySelector('.capture-stack'),fx=root.querySelector('.capture-fx'),plus=root.querySelector('.capture-plus');
 let epoch=0;
 const motion=()=>typeof Element.prototype.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 function cancel(){epoch++;for(const el of [...stack.children,...fx.children]){el.classList.remove('capture-entering');for(const a of el.getAnimations?.()||[])a.cancel()}fx.replaceChildren()}
 function show(entries){cancel();stack.replaceChildren();let visible=entries.slice(-3);plus.hidden=visible.length>0;for(let i=0;i<visible.length;i++)stack.append(sheet(visible[i].type||'?',visible.length-1-i))}
 function pulse(id){if(id!==epoch||!motion())return;const p=document.createElement('span');p.className='capture-pulse';fx.append(p);const a=p.animate([{opacity:.85,transform:'translate(-50%,-30%) rotateX(58deg) scale(.8)'},{opacity:0,transform:'translate(-50%,-30%) rotateX(58deg) scale(1.7)'}],{duration:500,easing:'ease-out'});a.finished.catch(()=>{}).then(()=>p.remove());
 for(let i=0;i<6;i++){const angle=i/6*Math.PI*2,s=document.createElement('span');s.className='capture-spark';fx.append(s);let x=Math.cos(angle)*67,y=Math.sin(angle)*27;const a=s.animate([{opacity:0,transform:'translate(0,0) scale(.4)'},{opacity:1,transform:'translate('+x*.52+'px,'+y*.52+'px)',offset:.28},{opacity:0,transform:'translate('+x+'px,'+(y-6)+'px) scale(.4)'}],{duration:380,easing:'ease-out'});a.finished.catch(()=>{}).then(()=>s.remove())}}
 async function animateAdded(count){
 if(!count||!motion())return;
 const id=epoch,selected=[...stack.children].slice(-Math.min(3,count));
 selected.forEach(card=>card.classList.add('capture-entering'));
 // System file pickers can resume the browser before the stage is painted.
 if(typeof requestAnimationFrame==='function')await new Promise(resolve=>{
  const fallback=setTimeout(resolve,80);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(fallback);resolve()}));
 });
 if(id!==epoch)return;
 const animations=selected.flatMap((card,i)=>{card.classList.remove('capture-entering');const slot=Number(card.className.match(/capture-slot-(\d)/)[1]);try{const a=card.animate([{opacity:0,transform:'translate(-50%,-140px) rotate(22deg) rotateX(-20deg) scale(.72)'},{opacity:1,transform:'translate(-50%,-78px) rotate(3deg) scale(1.03)',offset:.35},{opacity:1,transform:'translate(-50%,-27px) rotate(-11deg) scale(.94)',offset:.72},{opacity:1,transform:positions[slot]}],{duration:640,delay:i*155,easing:'cubic-bezier(.24,.75,.22,1)',fill:'backwards'});a.finished.then(()=>pulse(id)).catch(()=>{});return [a]}catch{return []}});
 if(!animations.length)return;
 let guard;await Promise.race([Promise.allSettled(animations.map(a=>a.finished)),new Promise(r=>{guard=setTimeout(r,1100)})]);clearTimeout(guard);
 if(id===epoch)await new Promise(r=>setTimeout(r,180));
 }
 async function play(entries){show(entries);await animateAdded(entries.length)}
 return {show,animateAdded,play,cancel};
}
