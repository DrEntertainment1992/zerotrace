import {createCapture} from '../capture.js?v=0155';
import {viewportCamera} from './layouts.mjs?v=01213';
import {makePaths,InstanceRenderer} from './instance-render.mjs?v=01213';
import {isDwgSizeAllowed} from './limits.mjs?v=01212';
import {labelLayout,LABEL_REFERENCE_PX,sheetLabels} from './labels.mjs?v=0127';
import {relativePoint,screenBounds,fitCamera,initialRegion,hitRegion,dragRegion,regionBounds} from './camera.mjs?v=0124';
// Local, read-only top-view camera. Original input is never edited or uploaded.
const $=id=>document.getElementById(id),capture=createCapture($('capture'));
const app={rotation:0,fitLocked:true,regDrag:null,editIndex:-1,editPrevious:-1,frames:[],layouts:[],focus:null,focusActive:false,selectedLayout:-1,selectedFrame:-1,regionMode:false,selection:null,expanded:false,worker:null,file:null,data:null,generation:0,timer:null,paths:[],instanceRenderer:null,visible:new Map(),scale:1,fitScale:1,cx:0,cy:0,ox:0,oy:0,width:1,height:1,dpr:1,raf:0};
const c=$('drawing'),ctx=c.getContext('2d',{alpha:false}),touches=new Map();
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('cad-error',error)}
function finishWorker(){app.worker?.terminate();app.worker=null;clearTimeout(app.timer);app.timer=null;$('idle').classList.remove('loading');$('cancel').hidden=true}
function clear(){
 if(app.expanded)expand(false);
 app.generation++;capture.show([]);finishWorker();app.frames=[];app.layouts=[];app.focus=null;app.focusActive=false;app.selectedLayout=-1;app.selectedFrame=-1;app.rotation=0;app.fitLocked=true;setRegion(false);app.file=null;app.data=null;app.paths=[];app.instanceRenderer?.clearCache();app.instanceRenderer=null;app.visible.clear();touches.clear();$('workspace').hidden=true;$('idle').hidden=false;$('pick-text').textContent='Открыть DWG';$('layers').replaceChildren();$('warning-list').replaceChildren();
 $('filename').textContent='';$('facts').textContent='';$('labels-list').replaceChildren();$('label-search').value='';status('Бета · до 10 МиБ на любом устройстве · только доверенные файлы');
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
function viewBounds(){return app.layouts[app.selectedLayout]?.bounds??app.frames[app.selectedFrame]?.bounds??(app.focusActive?app.focus?.bounds:null)??app.data.bounds}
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
 const paper=app.layouts[app.selectedLayout];
 let count=0;
 if(paper){
  for(const v of paper.viewports){
   const view=viewportCamera(v,app,app.modelOrigin);if(!view)continue;
   const [x0,y0,x1,y1]=view.clip;
   if(x1<0||y1<0||x0>w||y0>h)continue;
   ctx.save();ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();
   const visible=new Map(app.visible);for(const l of v.frozen)visible.set(l,false);view.visible=visible;
   // Frozen-layer sets vary per viewport; vector rendering avoids sharing stale raster tiles.
   view.disableRaster=v.frozen.length>0;
   count+=drawScene(app.paths,app.instanceRenderer,app.data.texts,view);
   ctx.restore();ctx.strokeStyle='#7898b66d';ctx.lineWidth=1;ctx.strokeRect(x0,y0,x1-x0,y1-y0);
  }
  count+=drawScene(paper.paths,null,paper.texts,app);
 }else count=drawScene(app.paths,app.instanceRenderer,currentLabels(),app);
 ctx.restore();
 $('labels-shown').textContent='Текст '+count;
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
function drawScene(paths,instances,labels,view){
 const {width:w,height:h,scale:s,cx,cy}=view;
 const [left,top,right,bottom]=view.clip??[0,0,w,h];
 ctx.save();ctx.translate(w/2+cx,h/2+cy);ctx.rotate(view.rotation*Math.PI/2);ctx.scale(s,-s);
 ctx.lineWidth=1/s;ctx.lineJoin='round';ctx.lineCap='round';
 instances?.draw(ctx,view);
 for(const g of paths){if(view.visible.get(g.layer)===false)continue;if(g.bounds){const b=screenBounds(g.bounds,view);if(b[2]<left-2||b[3]<top-2||b[0]>right+2||b[1]>bottom+2)continue}ctx.strokeStyle=g.color;if(g.fill){ctx.fillStyle=g.color;ctx.fill(g.path)}else ctx.stroke(g.path)}
 ctx.restore();
 const layout=labelLayout(labels,view,(line,size)=>{ctx.font=size+'px system-ui, sans-serif';ctx.textAlign='left';ctx.textBaseline='alphabetic';const m=ctx.measureText(line);return {width:m.width,ascent:m.actualBoundingBoxAscent||size*.8,descent:m.actualBoundingBoxDescent||0}});
 let count=0;
 for(const a of layout.items){if(a.box[2]<left||a.box[3]<top||a.box[0]>right||a.box[1]>bottom)continue;count++;const {t,x,y,size,lines,angle,align,dy,widthFactor,lineHeight}=a,ratio=size/LABEL_REFERENCE_PX;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(widthFactor*ratio,ratio);ctx.fillStyle=t.color;ctx.font=LABEL_REFERENCE_PX+'px system-ui, sans-serif';ctx.textAlign=align;ctx.textBaseline='alphabetic';
  for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],0,dy/ratio+i*LABEL_REFERENCE_PX*lineHeight);ctx.restore();
 }

 return count;
}
function zoom(f,x=app.width/2,y=app.height/2){
 if(!app.data||app.regionMode)return;
 app.fitLocked=false;const old=app.scale,next=Math.max(app.fitScale*.05,Math.min(1e9,app.fitScale*1e8,old*f));
 app.cx=x-app.width/2-(x-app.width/2-app.cx)*next/old;app.cy=y-app.height/2-(y-app.height/2-app.cy)*next/old;app.scale=next;schedule();
}
function ready(data){
 app.data=data;app.frames=data.frames??[];app.selectedFrame=-1;app.selectedLayout=-1;app.focus=data.focus??null;app.focusActive=!!app.focus;
 const [x0,y0,x1,y1]=app.focus?.bounds??data.bounds;app.ox=(x0+x1)/2;app.oy=(y0+y1)/2;app.modelOrigin={ox:app.ox,oy:app.oy};
 app.layouts=(data.layouts??[]).map(l=>{
  const [a,b,c,d]=l.bounds,ox=(a+c)/2,oy=(b+d)/2;
  const paths=makePaths(l.groups,ox,oy);return {...l,groups:[],paths,ox,oy};
 });data.layouts=[];renderFrames();
 app.paths=makePaths(data.groups,app.ox,app.oy);
 app.instanceRenderer=data.instances?.length?new InstanceRenderer(data):null;
 app.visible=new Map(data.layers.map(l=>[l.name,l.visible]));
 app.data.groups=[];app.data.templates=[];app.data.instances=[]; // Path2D owns rendered geometry; discard packed arrays.
 $('idle').hidden=true;$('workspace').hidden=false;$('pick-text').textContent='Открыть другой DWG';$('filename').textContent=app.file.name;
 $('facts').textContent=data.version+' · '+data.total.toLocaleString('ru')+' объектов модели\n'+(data.nativeEntities??data.total).toLocaleString('ru')+' элементов DWG · '+(data.nativeObjects??data.total).toLocaleString('ru')+' объектов\n'+data.drawn.toLocaleString('ru')+' отрисованных элементов\n'+data.vertices.toLocaleString('ru')+' вершин в памяти'+(data.virtualVertices>data.vertices?' · '+data.virtualVertices.toLocaleString('ru')+' с учётом копий':'')+' · '+data.ms+' мс чтение';
 const layers=$('layers');layers.replaceChildren();
 for(const l of data.layers){const row=document.createElement('label');row.className='cad-layer';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=l.visible;checkbox.addEventListener('change',()=>{app.visible.set(l.name,checkbox.checked);app.instanceRenderer?.clearCache();schedule()});const span=document.createElement('span');span.textContent=l.name;row.append(checkbox,span);layers.append(row)}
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
 if(!file||!isDwgSizeAllowed(file.size)){status('Файл должен быть от 24 байт до 10 МиБ.',true);return}
 app.file=file;$('cancel').hidden=false;status('Проверяем формат DWG…');
 try{
  const header=new TextDecoder().decode(await file.slice(0,6).arrayBuffer());
  if(token!==app.generation)return;
  if(!/^AC10(?:09|12|14|15|18|21|24|27|32)$/.test(header))throw Error('Это не поддерживаемый DWG');
  const animation=capture.play([{type:'DWG'}]);
  const worker=new Worker(new URL('./worker.mjs?v=01214',import.meta.url),{type:'module'});app.worker=worker;
  app.timer=setTimeout(()=>{if(token===app.generation){clear();status('Превышено время обработки. Попробуйте меньший чертёж.',true)}},30000);
  worker.onmessage=async({data:r})=>{if(token!==app.generation)return;if(r.status){status(r.status);return}finishWorker();if(r.error){clear();status(r.error,true);return}await animation;if(token!==app.generation)return;try{ready(r.data)}catch(e){clear();status('Не удалось отрисовать чертёж: '+e.message,true)}};
  worker.onerror=()=>{if(token===app.generation){clear();status('Не удалось запустить CAD-движок. Попробуйте другой браузер.',true)}};
  worker.postMessage({file});
 }catch(e){if(token===app.generation){clear();status(e.message,true)}}
}
function currentLabels(){return app.data?sheetLabels(app.data.texts,app.frames[app.selectedFrame]?.bounds,app.visible):[]}
function renderLabelList(){
 const root=$('labels-list');root.replaceChildren();if(!app.data)return;
 const q=$('label-search').value.trim().toLocaleLowerCase('ru'), matches=(app.layouts[app.selectedLayout]?.texts??app.data.texts).filter(t=>!q||t.text.toLocaleLowerCase('ru').includes(q));
 for(const t of matches.slice(0,100)){
  const b=document.createElement('button');b.type='button';b.className='cad-label-row';b.textContent=t.text;
  b.onclick=()=>{if(!app.data)return;const checkbox=[...$('layers').querySelectorAll('input')].find((c,i)=>app.data.layers[i]?.name===t.layer);if(checkbox){checkbox.checked=true;app.visible.set(t.layer,true);app.instanceRenderer?.clearCache()}app.selectedFrame=-1;renderFrames();app.fitScale=fitValue();app.scale=Math.max(app.fitScale*.05,Math.min(1e9,app.fitScale*1e8,Math.max(app.fitScale,20/t.h)));const p=relativePoint(t.x,t.y,app.ox,app.oy,app.rotation);app.cx=-p.x*app.scale-app.width*.22;app.cy=-p.y*app.scale;app.fitLocked=false;schedule();$('viewport').scrollIntoView({block:'center'})};
  root.append(b);
 }
 $('label-results').textContent=matches.length>100?'Показано 100 из '+matches.length:matches.length+' подписей';
}
function renderFrames(){
 const tabs=$('sheet-tabs');tabs.replaceChildren();
 function add(name,frame,layout,title=name){
  const button=document.createElement('button');button.type='button';button.setAttribute('role','tab');button.textContent=name;button.title=title;
  const active=app.selectedFrame===frame&&app.selectedLayout===layout;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;
  button.onclick=()=>selectSheet(frame,layout);tabs.append(button);
 }
 add('Модель',-1,-1,'Пространство модели');
 for(let i=0;i<app.frames.length;i++){const f=app.frames[i];add(f.name+(f.kind==='probable'?' · предп.':''),i,-1,f.name+(f.kind==='probable'?' · предположительная рамка':' · рамка модели'))}
 for(let i=0;i<app.layouts.length;i++){const l=app.layouts[i];add(/^Layout\d+$/i.test(l.name)?'Лист '+l.name.match(/\d+/)[0]+' · DWG':l.name,-1,i,l.name+' · лист DWG')}
 const paper=app.layouts[app.selectedLayout];$('region').hidden=!!paper;$('frame-count').textContent=paper?paper.empty?'Пустой лист':paper.warnings.length?'Неполный лист · бета':'Лист DWG · бета':app.frames.length?'Рамок: '+app.frames.length:'Рамки не найдены';
 updateFocusControl();
 $('view-description').textContent=paper?paper.name:app.frames[app.selectedFrame]?.name??'Модель · вид сверху';
 if(!app.regionMode)$('region').textContent=app.selectedFrame>=0?'Рамка':'Область';
 requestAnimationFrame(()=>{const active=tabs.querySelector('[aria-selected=true]');if(active&&(active.offsetLeft<tabs.scrollLeft||active.offsetLeft+active.offsetWidth>tabs.scrollLeft+tabs.clientWidth))tabs.scrollLeft=active.offsetLeft-8});
}
function updateFocusControl(){
 const b=$('focus-toggle'),model=app.selectedFrame<0&&app.selectedLayout<0;
 b.hidden=!app.focus||!model||app.regionMode;b.textContent=app.focusActive?'Весь чертёж':'Основной вид';
 b.setAttribute('aria-pressed',String(app.focusActive));
 if(model&&app.focus&&!app.regionMode)$('frame-count').textContent=app.focusActive?'Автофокус':'Все объекты';
}
$('focus-toggle').onclick=()=>{if(!app.data||!app.focus||app.regionMode)return;app.focusActive=!app.focusActive;updateFocusControl();fit()};
function selectSheet(frame,layout){
 if(!app.data)return;
 app.selectedFrame=frame;app.selectedLayout=layout;const paper=app.layouts[layout];
 app.ox=paper?.ox??app.modelOrigin.ox;app.oy=paper?.oy??app.modelOrigin.oy;
 setRegion(false);renderFrames();$('label-count').textContent='· '+(paper?.texts??app.data.texts).length;renderLabelList();
 if(paper)status(paper.empty?'Лист DWG пуст':paper.warnings.length?'Лист открыт не полностью: '+paper.warnings[0]:'Лист DWG открыт · локально');
 else status(app.data.warnings.length||app.data.decodeWarning?'Чертёж открыт · некоторые элементы не отображаются':'Чертёж открыт · локально');
 fit();
}
$('sheet-tabs').onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 const buttons=[...$('sheet-tabs').querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
 if(i<0)return;e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
 buttons[n].click();$('sheet-tabs').children[n]?.focus({preventScroll:true});
};
function setRegion(on){
 app.regionMode=on;app.selection=null;app.regDrag=null;touches.clear();
 $('region').setAttribute('aria-pressed',String(on));$('region').textContent=on?'Отмена':(app.selectedFrame>=0?'Рамка':'Область');
 $('region-apply').hidden=!on;$('region-hint').hidden=!on;c.classList.toggle('region-select',on);updateFocusControl();schedule()
}
function beginRegion(){
 if(!app.data||app.selectedLayout>=0)return;
 app.editPrevious=app.selectedFrame;app.editIndex=app.selectedFrame;app.editFocus=app.focusActive;
 const current=app.frames[app.selectedFrame]?.bounds;
 if(current){app.selectedFrame=-1;if(app.focus&&!(current[0]>=app.focus.bounds[0]&&current[1]>=app.focus.bounds[1]&&current[2]<=app.focus.bounds[2]&&current[3]<=app.focus.bounds[3]))app.focusActive=false;renderFrames();fit()}
 setRegion(true);app.selection=initialRegion(app.width,app.height,current?screenBounds(current,app):undefined);schedule()
}
function cancelRegion(){
 if(!app.regionMode)return;
 app.selectedFrame=app.editPrevious;app.focusActive=app.editFocus;setRegion(false);renderFrames();if(app.selectedFrame>=0)fit()
}
function applyRegion(){
 if(!app.regionMode||!app.selection)return;
 const bounds=regionBounds(app.selection,app);
 if(app.editIndex>=0&&app.frames[app.editIndex]){
  const old=app.frames[app.editIndex];app.frames[app.editIndex]={name:old.name,bounds,kind:'manual'};app.selectedFrame=app.editIndex;
 }else if(app.frames.length<50){app.frames.push({name:'Область '+(app.frames.filter(v=>v.name.startsWith('Область')).length+1),bounds,kind:'manual'});app.selectedFrame=app.frames.length-1}
 app.focusActive=app.editFocus;setRegion(false);renderFrames();fit()
}
$('region').onclick=()=>app.regionMode?cancelRegion():beginRegion();
$('region-apply').onclick=applyRegion;
$('rotate').onclick=rotate;
function expand(value){
 app.expanded=value;$('viewport').classList.toggle('is-expanded',value);document.body.classList.toggle('cad-expanded',value);
 const b=$('expand');b.setAttribute('aria-pressed',String(value));b.setAttribute('aria-label',value?'Выйти из полноэкранного режима':'На весь экран');b.textContent=value?'✕':'⛶';
 if(app.data)resize();
}
$('label-search').oninput=renderLabelList;
$('expand').onclick=()=>expand(!app.expanded);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(app.regionMode)cancelRegion();else if(app.expanded)expand(false)}});
function selectAll(value){for(const checkbox of $('layers').querySelectorAll('input'))checkbox.checked=value;for(const k of app.visible.keys())app.visible.set(k,value);app.instanceRenderer?.clearCache();schedule()}
$('all-on').onclick=()=>selectAll(true);$('all-off').onclick=()=>selectAll(false);$('fit').onclick=()=>{if(app.regionMode)cancelRegion();fit()};$('zoom-in').onclick=()=>zoom(1.3);$('zoom-out').onclick=()=>zoom(1/1.3);$('close').onclick=clear;$('cancel').onclick=clear;
$('dwg-file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)open(file)};
for(const target of [$('pick'),$('idle')]){
target.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('dwg-file').click()}};
target.ondragover=e=>{e.preventDefault();target.classList.add('over')};target.ondragleave=()=>target.classList.remove('over');target.ondrop=e=>{e.preventDefault();target.classList.remove('over');if(e.dataTransfer.files.length===1)open(e.dataTransfer.files[0]);else status('Выберите один DWG',true)};
}
c.addEventListener('wheel',e=>{e.preventDefault();const r=c.getBoundingClientRect();zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.002),e.clientX-r.left,e.clientY-r.top)},{passive:false});
function local(e){const r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
c.addEventListener('pointerdown',e=>{
 if(!app.data)return;c.setPointerCapture(e.pointerId);const p=local(e);
 if(app.regionMode){if(app.selection&&!app.regDrag)app.regDrag={pointer:e.pointerId,start:p,rect:[...app.selection],mode:hitRegion(app.selection,p)};return}
 touches.set(e.pointerId,p);c.classList.add('dragging')
});
c.addEventListener('pointermove',e=>{
 if(app.regionMode){
  const d=app.regDrag;if(d?.pointer===e.pointerId){const p=local(e);app.selection=dragRegion(d.rect,d.mode,p.x-d.start.x,p.y-d.start.y,app.width,app.height);schedule()}return
 }
 if(!touches.has(e.pointerId))return;const old=touches.get(e.pointerId),now=local(e);
 if(touches.size===1){
  app.fitLocked=false;app.cx+=now.x-old.x;app.cy+=now.y-old.y;schedule()
 }
 else if(touches.size===2){const other=[...touches.entries()].find(([k])=>k!==e.pointerId)[1],d0=Math.hypot(old.x-other.x,old.y-other.y),d1=Math.hypot(now.x-other.x,now.y-other.y);const mx=(old.x+other.x)/2,my=(old.y+other.y)/2;if(d0>0&&d1>0)zoom(d1/d0,mx,my);app.cx+=(now.x-old.x)/2;app.cy+=(now.y-old.y)/2;schedule()}
 touches.set(e.pointerId,now)
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(evt,e=>{
 if(app.regionMode&&app.regDrag?.pointer===e.pointerId){app.regDrag=null;schedule();return}
 touches.delete(e.pointerId);if(!touches.size)c.classList.remove('dragging')
});
$('download-original').onclick=()=>{if(!app.file)return;const url=URL.createObjectURL(app.file),a=document.createElement('a');a.href=url;a.download=app.file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
new ResizeObserver(resize).observe(c);
window.addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);
window.addEventListener('pagehide',clear);
