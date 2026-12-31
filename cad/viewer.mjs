// Local, read-only top-view camera. Original input is never edited or uploaded.
const $=id=>document.getElementById(id);
const app={worker:null,file:null,data:null,generation:0,timer:null,paths:[],visible:new Map(),scale:1,fitScale:1,cx:0,cy:0,ox:0,oy:0,width:1,height:1,dpr:1,raf:0};
const c=$('drawing'),ctx=c.getContext('2d',{alpha:false}),touches=new Map();
const max=(/iPhone|iPad|Android|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>0?5:10)*1024**2;
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('cad-error',error)}
function finishWorker(){app.worker?.terminate();app.worker=null;clearTimeout(app.timer);app.timer=null;$('idle').classList.remove('loading');$('cancel').hidden=true}
function clear(){
 app.generation++;finishWorker();app.file=null;app.data=null;app.paths=[];app.visible.clear();touches.clear();$('workspace').hidden=true;$('idle').hidden=false;$('pick-text').textContent='+ Открыть DWG';$('layers').replaceChildren();$('warning-list').replaceChildren();
 $('filename').textContent='';$('facts').textContent='';status('Бета · до 10 МиБ (на телефонах до 5 МиБ) · только доверенные файлы');
}
function resize(){
 if($('workspace').hidden)return;
 const box=c.getBoundingClientRect();app.width=Math.max(1,box.width);app.height=Math.max(1,box.height);app.dpr=Math.min(devicePixelRatio||1,2);
 c.width=Math.floor(app.width*app.dpr);c.height=Math.floor(app.height*app.dpr);schedule();
}
function fit(){
 if(!app.data)return;
 const [minX,minY,maxX,maxY]=app.data.bounds;
 const w=Math.max(maxX-minX,1e-8),h=Math.max(maxY-minY,1e-8);
 app.fitScale=Math.max(1e-14,Math.min(1e9,Math.min((app.width-48)/w,(app.height-48)/h)));
 app.scale=app.fitScale;app.cx=0;app.cy=0;schedule();
}
function schedule(){if(!app.raf)app.raf=requestAnimationFrame(draw)}
function draw(){
 app.raf=0;const {width:w,height:h,dpr:d,scale:s,cx,cy}=app;
 ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#111b26';ctx.fillRect(0,0,w,h);
 if(!app.data)return;
 // Grid in screen space, independent of geometry.
 ctx.strokeStyle='#1b2b3c';ctx.lineWidth=1;ctx.beginPath();for(let x=(w/2+cx)%32;x<w;x+=32){ctx.moveTo(x,0);ctx.lineTo(x,h)}for(let y=(h/2+cy)%32;y<h;y+=32){ctx.moveTo(0,y);ctx.lineTo(w,y)}ctx.stroke();
 ctx.save();ctx.translate(w/2+cx,h/2+cy);ctx.scale(s,-s);
 ctx.lineWidth=1/s;ctx.lineJoin='round';ctx.lineCap='round';
 for(const g of app.paths){if(app.visible.get(g.layer)===false)continue;ctx.strokeStyle=g.color;if(g.fill){ctx.fillStyle=g.color;ctx.fill(g.path)}else ctx.stroke(g.path)}
 ctx.restore();
 for(const t of app.data.texts){if(app.visible.get(t.layer)===false)continue;const x=w/2+cx+(t.x-app.ox)*s,y=h/2+cy-(t.y-app.oy)*s,fs=t.h*s;if(fs<3||fs>3000||x>w+fs*10||x<-fs*100||y>h+fs*8||y<-fs*8)continue;
  ctx.save();ctx.translate(x,y);ctx.rotate(-t.a);ctx.fillStyle=t.color;ctx.font=Math.min(1000,fs)+'px system-ui, sans-serif';ctx.textBaseline='alphabetic';for(const [i,line] of t.text.split('\n').slice(0,20).entries())ctx.fillText(line,0,i*fs*1.25);ctx.restore();
 }
 $('zoom-label').textContent=Math.round(s/app.fitScale*100)+'%';
}
function zoom(f,x=app.width/2,y=app.height/2){
 if(!app.data)return;
 const old=app.scale,next=Math.max(app.fitScale*.05,Math.min(app.fitScale*1000,old*f));
 app.cx=x-app.width/2-(x-app.width/2-app.cx)*next/old;app.cy=y-app.height/2-(y-app.height/2-app.cy)*next/old;app.scale=next;schedule();
}
function ready(data){
 app.data=data;const [x0,y0,x1,y1]=data.bounds;app.ox=(x0+x1)/2;app.oy=(y0+y1)/2;
 app.paths=data.groups.map(g=>{const path=new Path2D(),v=g.data;let move=true;for(let i=0;i<v.length;i+=2){if(!Number.isFinite(v[i])){if(g.fill&&!move)path.closePath();move=true;continue}const x=v[i]-app.ox,y=v[i+1]-app.oy;if(move)path.moveTo(x,y);else path.lineTo(x,y);move=false}return {layer:g.layer,color:g.color,fill:g.fill,path}});
 app.visible=new Map(data.layers.map(l=>[l.name,l.visible]));
 app.data.groups=[]; // Path2D owns rendered geometry; discard the extra arrays.
 $('idle').hidden=true;$('workspace').hidden=false;$('pick-text').textContent='Открыть другой DWG';$('filename').textContent=app.file.name;
 $('facts').textContent=data.version+' · '+data.total.toLocaleString('ru')+' объектов модели\n'+data.drawn.toLocaleString('ru')+' отрисованных элементов\n'+data.vertices.toLocaleString('ru')+' вершин · '+data.ms+' мс чтение';
 const layers=$('layers');layers.replaceChildren();
 for(const l of data.layers){const row=document.createElement('label');row.className='cad-layer';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=l.visible;checkbox.addEventListener('change',()=>{app.visible.set(l.name,checkbox.checked);schedule()});const span=document.createElement('span');span.textContent=l.name;row.append(checkbox,span);layers.append(row)}
 $('layer-count').textContent='· '+data.layers.length;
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
  const worker=new Worker(new URL('./worker.mjs?v=012',import.meta.url),{type:'module'});app.worker=worker;
  app.timer=setTimeout(()=>{if(token===app.generation){clear();status('Превышено время обработки. Попробуйте меньший чертёж.',true)}},30000);
  worker.onmessage=({data:r})=>{if(token!==app.generation)return;if(r.status){status(r.status);return}finishWorker();if(r.error){clear();status(r.error,true);return}try{ready(r.data)}catch(e){clear();status('Не удалось отрисовать чертёж: '+e.message,true)}};
  worker.onerror=()=>{if(token===app.generation){clear();status('Не удалось запустить CAD-движок. Попробуйте другой браузер.',true)}};
  worker.postMessage({file});
 }catch(e){if(token===app.generation){clear();status(e.message,true)}}
}
function selectAll(value){for(const checkbox of $('layers').querySelectorAll('input'))checkbox.checked=value;for(const k of app.visible.keys())app.visible.set(k,value);schedule()}
$('all-on').onclick=()=>selectAll(true);$('all-off').onclick=()=>selectAll(false);$('fit').onclick=fit;$('zoom-in').onclick=()=>zoom(1.3);$('zoom-out').onclick=()=>zoom(1/1.3);$('close').onclick=clear;$('cancel').onclick=clear;
$('dwg-file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)open(file)};
$('pick').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('dwg-file').click()}};
$('pick').ondragover=e=>{e.preventDefault();$('pick').classList.add('over')};$('pick').ondragleave=()=>$('pick').classList.remove('over');$('pick').ondrop=e=>{e.preventDefault();$('pick').classList.remove('over');if(e.dataTransfer.files.length===1)open(e.dataTransfer.files[0]);else status('Выберите один DWG',true)};
c.addEventListener('wheel',e=>{e.preventDefault();const r=c.getBoundingClientRect();zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.002),e.clientX-r.left,e.clientY-r.top)},{passive:false});
function local(e){const r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
c.addEventListener('pointerdown',e=>{if(!app.data)return;c.setPointerCapture(e.pointerId);touches.set(e.pointerId,local(e));c.classList.add('dragging')});
c.addEventListener('pointermove',e=>{if(!touches.has(e.pointerId))return;const old=touches.get(e.pointerId),now=local(e);
 if(touches.size===1){app.cx+=now.x-old.x;app.cy+=now.y-old.y;schedule()}
 else if(touches.size===2){const other=[...touches.entries()].find(([k])=>k!==e.pointerId)[1],d0=Math.hypot(old.x-other.x,old.y-other.y),d1=Math.hypot(now.x-other.x,now.y-other.y);const mx=(old.x+other.x)/2,my=(old.y+other.y)/2;if(d0>0&&d1>0)zoom(d1/d0,mx,my);app.cx+=(now.x-old.x)/2;app.cy+=(now.y-old.y)/2;schedule()}
 touches.set(e.pointerId,now);
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(evt,e=>{touches.delete(e.pointerId);if(!touches.size)c.classList.remove('dragging')});
$('download-original').onclick=()=>{if(!app.file)return;const url=URL.createObjectURL(app.file),a=document.createElement('a');a.href=url;a.download=app.file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
new ResizeObserver(resize).observe($('viewport'));
window.addEventListener('pagehide',clear);
