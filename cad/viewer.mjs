import {labelLayout,hitLabel,sheetLabels} from './labels.mjs?v=0126';
import {relativePoint,screenBounds,fitCamera,initialRegion,hitRegion,dragRegion,regionBounds} from './camera.mjs?v=0124';
// Local, read-only top-view camera. Original input is never edited or uploaded.
const $=id=>document.getElementById(id);
const app={rotation:0,fitLocked:true,regDrag:null,editIndex:-1,editPrevious:-1,frames:[],selectedFrame:-1,regionMode:false,selection:null,readable:true,labelLayout:null,tap:null,readerCount:80,expanded:false,worker:null,file:null,data:null,generation:0,timer:null,paths:[],visible:new Map(),scale:1,fitScale:1,cx:0,cy:0,ox:0,oy:0,width:1,height:1,dpr:1,raf:0};
const c=$('drawing'),ctx=c.getContext('2d',{alpha:false}),touches=new Map();
const max=(/iPhone|iPad|Android|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>0?5:10)*1024**2;
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('cad-error',error)}
function finishWorker(){app.worker?.terminate();app.worker=null;clearTimeout(app.timer);app.timer=null;$('idle').classList.remove('loading');$('cancel').hidden=true}
function clear(){
 closeReader();app.labelLayout=null;app.tap=null;
 if(app.expanded)expand(false);
 app.generation++;finishWorker();app.frames=[];app.selectedFrame=-1;app.rotation=0;app.fitLocked=true;setRegion(false);app.file=null;app.data=null;app.paths=[];app.visible.clear();touches.clear();$('workspace').hidden=true;$('idle').hidden=false;$('pick-text').textContent='+ Открыть DWG';$('layers').replaceChildren();$('warning-list').replaceChildren();
 $('filename').textContent='';$('facts').textContent='';$('labels-list').replaceChildren();$('label-search').value='';status('Бета · до 10 МиБ (на телефонах до 5 МиБ) · только доверенные файлы');
}
function resize(){
 if($('workspace').hidden)return;
 const box=c.getBoundingClientRect(),old=app.fitScale,was=app.scale;
 const oldW=app.width,oldH=app.height,newW=Math.max(1,box.width),newH=Math.max(1,box.height);
 if(Math.abs(oldW-newW)<.1&&Math.abs(oldH-newH)<.1&&app.dpr===Math.min(devicePixelRatio||1,3)&&c.width===Math.max(1,Math.floor(newW*app.dpr)))return;
 const prevRegion=app.regionMode&&app.selection?regionBounds(app.selection,app):null;
 app.width=newW;app.height=newH;app.dpr=Math.min(devicePixelRatio||1,3);
 c.width=Math.max(1,Math.floor(app.width*app.dpr));c.height=Math.max(1,Math.floor(app.height*app.dpr));
 if(app.data){
  if(app.fitLocked)fit();
  else{const next=fitValue();if(old&&was){app.scale=next*was/old;app.cx*=app.scale/was;app.cy*=app.scale/was}app.fitScale=next}
  if(prevRegion)app.selection=initialRegion(app.width,app.height,screenBounds(prevRegion,app));
 }
 schedule();
}
function fitValue(){return fitCamera(viewBounds(),app).scale}
function viewBounds(){return app.frames[app.selectedFrame]?.bounds??app.data.bounds}
function fit(){
 if(!app.data)return;
 const f=fitCamera(viewBounds(),app);app.fitScale=app.scale=f.scale;app.cx=f.cx;app.cy=f.cy;app.fitLocked=true;schedule()
}
function rotate(){
 if(!app.data)return;
 if(app.regionMode)cancelRegion();
 app.rotation=(app.rotation+1)%4;fit()
}
function schedule(){if(!app.raf)app.raf=requestAnimationFrame(draw)}
function draw(){
 app.raf=0;const {width:w,height:h,dpr:d,scale:s,cx,cy}=app;
 ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#111b26';ctx.fillRect(0,0,w,h);
 if(!app.data)return;
 // Grid in screen space, independent of geometry.
 ctx.strokeStyle='#1b2b3c';ctx.lineWidth=1;ctx.beginPath();for(let x=(w/2+cx)%32;x<w;x+=32){ctx.moveTo(x,0);ctx.lineTo(x,h)}for(let y=(h/2+cy)%32;y<h;y+=32){ctx.moveTo(0,y);ctx.lineTo(w,y)}ctx.stroke();
 ctx.save();
 const frame=app.frames[app.selectedFrame];
 if(frame){const [x0,y0,x1,y1]=screenBounds(frame.bounds,app);ctx.beginPath();ctx.rect(x0-.75,y0-.75,x1-x0+1.5,y1-y0+1.5);ctx.clip()}
 ctx.save();ctx.translate(w/2+cx,h/2+cy);ctx.rotate(app.rotation*Math.PI/2);ctx.scale(s,-s);
 ctx.lineWidth=1/s;ctx.lineJoin='round';ctx.lineCap='round';
 for(const g of app.paths){if(app.visible.get(g.layer)===false)continue;ctx.strokeStyle=g.color;if(g.fill){ctx.fillStyle=g.color;ctx.fill(g.path)}else ctx.stroke(g.path)}
 ctx.restore();
 const layout=labelLayout(currentLabels(),{...app,preserveNative:true,clip:frame?screenBounds(frame.bounds,app):undefined},(line,size)=>{ctx.font=size+'px system-ui, sans-serif';ctx.textAlign='left';ctx.textBaseline='alphabetic';const m=ctx.measureText(line);return {width:m.width,ascent:m.actualBoundingBoxAscent||size*.8,descent:m.actualBoundingBoxDescent||0}});
 app.labelLayout=layout;
 for(const a of layout.items){const {t,x,y,size,lines,expanded,angle,align,dy,widthFactor,lineHeight}=a;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(widthFactor,1);ctx.fillStyle=t.color;ctx.font=size+'px system-ui, sans-serif';ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.lineJoin='round';
  for(let i=0;i<lines.length;i++){if(expanded){ctx.strokeStyle='#111b26';ctx.lineWidth=2;ctx.strokeText(lines[i],0,dy+i*size*lineHeight)}ctx.fillText(lines[i],0,dy+i*size*lineHeight)}ctx.restore();
 }
 ctx.restore();
 $('labels-shown').textContent='Текст '+layout.items.length+'/'+layout.visible;
 $('labels-shown').title='Открыть все подписи текущего листа крупным текстом';
 if(app.regionMode&&app.selection){
  const [x,y,x1,y1]=app.selection,rw=x1-x,rh=y1-y;
  ctx.fillStyle='#07111caa';ctx.fillRect(0,0,w,y);ctx.fillRect(0,y1,w,h-y1);ctx.fillRect(0,y,x,rh);ctx.fillRect(x1,y,w-x1,rh);
  ctx.strokeStyle='#b9e2ff';ctx.lineWidth=2;ctx.strokeRect(x,y,rw,rh);
  for(const [u,v] of [[x,y],[x1,y],[x,y1],[x1,y1]]){ctx.beginPath();ctx.arc(u,v,10,0,Math.PI*2);ctx.fillStyle='#ecf8ff';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#4299e6';ctx.stroke();}
 }else if(frame){
  const [x,y,x1,y1]=screenBounds(frame.bounds,app);ctx.save();ctx.strokeStyle='#7898b66d';ctx.lineWidth=1;ctx.strokeRect(x,y,x1-x,y1-y);ctx.restore()
 }
 $('zoom-label').textContent=Math.round(s/app.fitScale*100)+'%';
}
function zoom(f,x=app.width/2,y=app.height/2){
 if(!app.data||app.regionMode)return;
 app.fitLocked=false;const old=app.scale,next=Math.max(app.fitScale*.05,Math.min(app.fitScale*1000,old*f));
 app.cx=x-app.width/2-(x-app.width/2-app.cx)*next/old;app.cy=y-app.height/2-(y-app.height/2-app.cy)*next/old;app.scale=next;schedule();
}
function ready(data){
 app.data=data;app.frames=data.frames??[];app.selectedFrame=-1;renderFrames();const [x0,y0,x1,y1]=data.bounds;app.ox=(x0+x1)/2;app.oy=(y0+y1)/2;
 app.paths=data.groups.map(g=>{const path=new Path2D(),v=g.data;let move=true;for(let i=0;i<v.length;i+=2){if(!Number.isFinite(v[i])){if(g.fill&&!move)path.closePath();move=true;continue}const x=v[i]-app.ox,y=v[i+1]-app.oy;if(move)path.moveTo(x,y);else path.lineTo(x,y);move=false}return {layer:g.layer,color:g.color,fill:g.fill,path}});
 app.visible=new Map(data.layers.map(l=>[l.name,l.visible]));
 app.data.groups=[]; // Path2D owns rendered geometry; discard the extra arrays.
 $('idle').hidden=true;$('workspace').hidden=false;$('pick-text').textContent='Открыть другой DWG';$('filename').textContent=app.file.name;
 $('facts').textContent=data.version+' · '+data.total.toLocaleString('ru')+' объектов модели\n'+data.drawn.toLocaleString('ru')+' отрисованных элементов\n'+data.vertices.toLocaleString('ru')+' вершин · '+data.ms+' мс чтение';
 const layers=$('layers');layers.replaceChildren();
 for(const l of data.layers){const row=document.createElement('label');row.className='cad-layer';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=l.visible;checkbox.addEventListener('change',()=>{app.visible.set(l.name,checkbox.checked);schedule()});const span=document.createElement('span');span.textContent=l.name;row.append(checkbox,span);layers.append(row)}
 $('layer-count').textContent='· '+data.layers.length;
 $('label-count').textContent='· '+data.texts.length;renderLabelList();
 const warnings=$('warning-list');warnings.replaceChildren();
 if(data.decodeWarning){const p=document.createElement('p');p.textContent='Декодер сообщил о неподдерживаемых данных: код '+data.decodeWarning+'.';warnings.append(p)}
 for(const item of data.warnings){const p=document.createElement('p');p.textContent=item.type+' — '+item.count;warnings.append(p)}
 $('warning-title').textContent=data.warnings.length||data.decodeWarning?'Неполный просмотр: ограничения':'Ограничения просмотра';
 if(data.warnings.length||data.decodeWarning)status('Чертёж открыт · некоторые элементы не отображаются');else status('Чертёж открыт · локально');
 resize();fit();
}
async function open(file){
 clear();const token=app.generation;
 if(!file||file.size<24||file.size>max){status('Файл должен быть от 24 байт до '+(max/1024**2)+' МиБ.',true);return}
 app.file=file;$('idle').classList.add('loading');$('cancel').hidden=false;status('Проверяем формат DWG…');
 try{
  const header=new TextDecoder().decode(await file.slice(0,6).arrayBuffer());
  if(token!==app.generation)return;
  if(!/^AC10(?:09|12|14|15|18|21|24|27|32)$/.test(header))throw Error('Это не поддерживаемый DWG');
  const worker=new Worker(new URL('./worker.mjs?v=0126',import.meta.url),{type:'module'});app.worker=worker;
  app.timer=setTimeout(()=>{if(token===app.generation){clear();status('Превышено время обработки. Попробуйте меньший чертёж.',true)}},30000);
  worker.onmessage=({data:r})=>{if(token!==app.generation)return;if(r.status){status(r.status);return}finishWorker();if(r.error){clear();status(r.error,true);return}try{ready(r.data)}catch(e){clear();status('Не удалось отрисовать чертёж: '+e.message,true)}};
  worker.onerror=()=>{if(token===app.generation){clear();status('Не удалось запустить CAD-движок. Попробуйте другой браузер.',true)}};
  worker.postMessage({file});
 }catch(e){if(token===app.generation){clear();status(e.message,true)}}
}
function currentLabels(){return app.data?sheetLabels(app.data.texts,app.frames[app.selectedFrame]?.bounds,app.visible):[]}
function closeReader(){const d=$('reader');if(d.open)d.close()}
function openReader(t=null){
 if(!app.data||app.regionMode)return;
 $('reader-title').textContent=app.frames[app.selectedFrame]?.name??'Весь чертёж';
 $('reader-text').hidden=!t;$('reader-text').textContent=t?.text??'';
 $('reader-search').value='';app.readerCount=80;renderReader();
 if(!$('reader').open)$('reader').showModal();
}
function renderReader(){
 const q=$('reader-search').value.trim().toLocaleLowerCase('ru'),all=currentLabels().filter(t=>!q||t.text.toLocaleLowerCase('ru').includes(q)),root=$('reader-list');
 root.replaceChildren();$('reader-total').textContent='Подписей: '+all.length;
 for(const t of all.slice(0,app.readerCount)){
  const b=document.createElement('button');b.type='button';b.className='reader-label';b.textContent=t.text;
  b.onclick=()=>{$('reader-text').hidden=false;$('reader-text').textContent=t.text;$('reader-body').scrollTop=0};root.append(b)
 }
 $('reader-more').hidden=all.length<=app.readerCount;
}
$('reader-close').onclick=closeReader;
$('reader-search').oninput=()=>{app.readerCount=80;renderReader()};
$('reader-more').onclick=()=>{app.readerCount+=80;renderReader()};
$('labels-shown').onclick=()=>openReader();
function renderLabelList(){
 const root=$('labels-list');root.replaceChildren();if(!app.data)return;
 const q=$('label-search').value.trim().toLocaleLowerCase('ru'), matches=app.data.texts.filter(t=>!q||t.text.toLocaleLowerCase('ru').includes(q));
 for(const t of matches.slice(0,100)){
  const b=document.createElement('button');b.type='button';b.className='cad-label-row';b.textContent=t.text;
  b.onclick=()=>{if(!app.data)return;const checkbox=[...$('layers').querySelectorAll('input')].find((c,i)=>app.data.layers[i]?.name===t.layer);if(checkbox){checkbox.checked=true;app.visible.set(t.layer,true)}app.selectedFrame=-1;renderFrames();app.fitScale=fitValue();app.scale=Math.max(app.fitScale*.05,Math.min(app.fitScale*1000,Math.max(app.fitScale,20/t.h)));const p=relativePoint(t.x,t.y,app.ox,app.oy,app.rotation);app.cx=-p.x*app.scale-app.width*.22;app.cy=-p.y*app.scale;app.fitLocked=false;schedule();$('viewport').scrollIntoView({block:'center'})};
  root.append(b);
 }
 $('label-results').textContent=matches.length>100?'Показано 100 из '+matches.length:matches.length+' подписей';
}
function renderFrames(){
 const select=$('frame-select');select.replaceChildren();
 const all=document.createElement('option');all.value='-1';all.textContent='Весь чертёж';select.append(all);
 for(let i=0;i<app.frames.length;i++){const f=app.frames[i],o=document.createElement('option');o.value=String(i);o.textContent=f.name+(f.kind==='probable'?' · предп.':'');select.append(o)}
 select.value=String(app.selectedFrame);if(!app.regionMode)$('region').textContent=app.selectedFrame>=0?'Рамка':'Область';$('frame-count').textContent=app.frames.length?'Рамок: '+app.frames.length:'Рамки не найдены';
}
function setRegion(on){
 app.regionMode=on;app.selection=null;app.regDrag=null;touches.clear();
 $('region').setAttribute('aria-pressed',String(on));$('region').textContent=on?'Отмена':(app.selectedFrame>=0?'Рамка':'Область');
 $('region-apply').hidden=!on;$('region-hint').hidden=!on;c.classList.toggle('region-select',on);schedule()
}
function beginRegion(){
 if(!app.data)return;
 app.editPrevious=app.selectedFrame;app.editIndex=app.selectedFrame;
 const current=app.frames[app.selectedFrame]?.bounds;
 if(current){app.selectedFrame=-1;renderFrames();fit()}
 setRegion(true);app.selection=initialRegion(app.width,app.height,current?screenBounds(current,app):undefined);schedule()
}
function cancelRegion(){
 if(!app.regionMode)return;
 app.selectedFrame=app.editPrevious;setRegion(false);renderFrames();if(app.selectedFrame>=0)fit()
}
function applyRegion(){
 if(!app.regionMode||!app.selection)return;
 const bounds=regionBounds(app.selection,app);
 if(app.editIndex>=0&&app.frames[app.editIndex]){
  const old=app.frames[app.editIndex];app.frames[app.editIndex]={name:old.name,bounds,kind:'manual'};app.selectedFrame=app.editIndex;
 }else if(app.frames.length<50){app.frames.push({name:'Область '+(app.frames.filter(v=>v.name.startsWith('Область')).length+1),bounds,kind:'manual'});app.selectedFrame=app.frames.length-1}
 setRegion(false);renderFrames();fit()
}
$('frame-select').onchange=()=>{app.selectedFrame=Number($('frame-select').value);setRegion(false);renderFrames();fit()};
$('region').onclick=()=>app.regionMode?cancelRegion():beginRegion();
$('region-apply').onclick=applyRegion;
$('rotate').onclick=rotate;
function expand(value){
 app.expanded=value;$('viewport').classList.toggle('is-expanded',value);document.body.classList.toggle('cad-expanded',value);
 const b=$('expand');b.setAttribute('aria-pressed',String(value));b.setAttribute('aria-label',value?'Выйти из полноэкранного режима':'На весь экран');b.textContent=value?'✕':'⛶';
 if(app.data)resize();
}
$('label-search').oninput=renderLabelList;
$('readable').onclick=()=>{app.readable=!app.readable;$('readable').setAttribute('aria-pressed',String(app.readable));$('readable').title=app.readable?'Читаемый текст: включён':'Точный масштаб текста';schedule()};
$('expand').onclick=()=>expand(!app.expanded);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('reader').open)return;if(app.regionMode)cancelRegion();else if(app.expanded)expand(false)}});
function selectAll(value){for(const checkbox of $('layers').querySelectorAll('input'))checkbox.checked=value;for(const k of app.visible.keys())app.visible.set(k,value);schedule()}
$('all-on').onclick=()=>selectAll(true);$('all-off').onclick=()=>selectAll(false);$('fit').onclick=()=>{if(app.regionMode)cancelRegion();fit()};$('zoom-in').onclick=()=>zoom(1.3);$('zoom-out').onclick=()=>zoom(1/1.3);$('close').onclick=clear;$('cancel').onclick=clear;
$('dwg-file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)open(file)};
$('pick').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('dwg-file').click()}};
$('pick').ondragover=e=>{e.preventDefault();$('pick').classList.add('over')};$('pick').ondragleave=()=>$('pick').classList.remove('over');$('pick').ondrop=e=>{e.preventDefault();$('pick').classList.remove('over');if(e.dataTransfer.files.length===1)open(e.dataTransfer.files[0]);else status('Выберите один DWG',true)};
c.addEventListener('wheel',e=>{e.preventDefault();const r=c.getBoundingClientRect();zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.002),e.clientX-r.left,e.clientY-r.top)},{passive:false});
function local(e){const r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
c.addEventListener('pointerdown',e=>{
 if(!app.data)return;c.setPointerCapture(e.pointerId);const p=local(e);
 if(app.regionMode){if(app.selection&&!app.regDrag)app.regDrag={pointer:e.pointerId,start:p,rect:[...app.selection],mode:hitRegion(app.selection,p)};return}
 if(!touches.size)app.tap={pointer:e.pointerId,start:p,moved:false};else app.tap=null;touches.set(e.pointerId,p);c.classList.add('dragging')
});
c.addEventListener('pointermove',e=>{
 if(app.regionMode){
  const d=app.regDrag;if(d?.pointer===e.pointerId){const p=local(e);app.selection=dragRegion(d.rect,d.mode,p.x-d.start.x,p.y-d.start.y,app.width,app.height);schedule()}return
 }
 if(!touches.has(e.pointerId))return;const old=touches.get(e.pointerId),now=local(e);
 if(touches.size===1){
  const tap=app.tap;if(tap&&!tap.moved&&Math.hypot(now.x-tap.start.x,now.y-tap.start.y)<7)return;
  if(tap)tap.moved=true;app.fitLocked=false;app.cx+=now.x-old.x;app.cy+=now.y-old.y;schedule()
 }
 else if(touches.size===2){const other=[...touches.entries()].find(([k])=>k!==e.pointerId)[1],d0=Math.hypot(old.x-other.x,old.y-other.y),d1=Math.hypot(now.x-other.x,now.y-other.y);const mx=(old.x+other.x)/2,my=(old.y+other.y)/2;if(d0>0&&d1>0)zoom(d1/d0,mx,my);app.cx+=(now.x-old.x)/2;app.cy+=(now.y-old.y)/2;schedule()}
 touches.set(e.pointerId,now)
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(evt,e=>{
 if(app.regionMode&&app.regDrag?.pointer===e.pointerId){app.regDrag=null;schedule();return}
 if(evt==='pointerup'&&app.tap?.pointer===e.pointerId&&!app.tap.moved&&touches.size===1&&app.labelLayout){
  const p=local(e),f=app.frames[app.selectedFrame],b=f?screenBounds(f.bounds,app):[0,0,app.width,app.height];
  if(Math.hypot(p.x-app.tap.start.x,p.y-app.tap.start.y)<7&&p.x>=b[0]&&p.x<=b[2]&&p.y>=b[1]&&p.y<=b[3]){const t=hitLabel(app.labelLayout,p);if(t)openReader(t)}
 }
 if(app.tap?.pointer===e.pointerId)app.tap=null;
 touches.delete(e.pointerId);if(!touches.size)c.classList.remove('dragging')
});
$('download-original').onclick=()=>{if(!app.file)return;const url=URL.createObjectURL(app.file),a=document.createElement('a');a.href=url;a.download=app.file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
new ResizeObserver(resize).observe(c);
window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
window.addEventListener('pagehide',clear);
