import {createCapture} from './capture.js?v=0155';
import {inspectFile,limits} from './formats.js';
import {VIDEO_MAX_FILES,VIDEO_MAX_CLIPS,VIDEO_MAX_BYTES,MIN_CLIP,timelineDuration,clipDuration,locateClip,splitClip,trimClip,validateTimeline,outputSize,fitPreview,projectLimit} from './video-timeline.mjs?v=0162';
const $=id=>document.getElementById(id),capture=createCapture($('capture')),video=$('preview'),policy=limits(),MiB=1024**2;
let sources=[],clips=[],undo=[],redo=[],current=0,selected=0,play=false,raf=0,seekEpoch=0,loading=false,busy=false,worker=null,workerTimer=null,resultURL=null,resultBlob=null,epoch=0;
const note=t=>$('status').textContent=t;
const screen=video.parentElement;
function fitVideo(){
 const box=screen.getBoundingClientRect(),fit=fitPreview(video.videoWidth,video.videoHeight,box.width,box.height);
 video.style.width=fit?fit.width+'px':'100%';video.style.height=fit?fit.height+'px':'100%';
}
video.addEventListener('loadedmetadata',fitVideo);
video.addEventListener('resize',fitVideo);
if(typeof ResizeObserver==='function')new ResizeObserver(fitVideo).observe(screen);
window.addEventListener('resize',fitVideo);
const fmt=t=>String(Math.floor(t/60000)).padStart(2,'0')+':'+(t/1000%60).toFixed(1).padStart(4,'0');
const offset=i=>timelineDuration(clips.slice(0,i));
const dims=()=>{const s=sources[clips[0]?.source];return s?outputSize(s.width,s.height,Number($('resolution').value)):null};
function cleanResult(){if(resultURL)URL.revokeObjectURL(resultURL);resultURL=resultBlob=null;$('result').hidden=true;$('download').removeAttribute('href')}
function stop(){play=false;seekEpoch++;cancelAnimationFrame(raf);raf=0;video.pause();$('play').textContent='▶';$('play').setAttribute('aria-label','Воспроизвести')}
function syncTime(){const total=timelineDuration(clips);$('scrub').max=String(total);$('scrub').value=String(Math.min(current,total));$('clock').textContent=fmt(current)+' / '+fmt(total)}
function setSelected(i){
 selected=Math.max(0,Math.min(i,clips.length-1));const c=clips[selected];$('clip-options').hidden=!c;
 for(const [i,b] of [...$('timeline').children].entries())b.setAttribute('aria-pressed',String(i===selected));
 if(c){const s=sources[c.source];$('clip-name').textContent='Фрагмент '+(selected+1)+' · '+s.file.name;$('start').value=(c.start/1000).toFixed(2);$('end').value=(c.end/1000).toFixed(2);$('start').max=$('end').max=String(s.duration/1000);$('mute').checked=!!c.mute}
 controls()
}
function controls(){
 const total=timelineDuration(clips),locked=loading||busy,c=clips[selected];
 $('open').disabled=locked;$('video-file').disabled=locked;$('clear').disabled=locked;$('add').disabled=locked||sources.length>=VIDEO_MAX_FILES||clips.length>=VIDEO_MAX_CLIPS;
 for(const id of ['play','scrub','split','remove','left','right','start','end','trim','start-here','end-here','mute'])$(id).disabled=locked||!c;
 $('left').disabled||=selected===0;$('right').disabled||=selected===clips.length-1;$('split').disabled||=clips.length>=VIDEO_MAX_CLIPS;
 $('undo').disabled=locked||!undo.length;$('redo').disabled=locked||!redo.length;$('export').disabled=locked||!clips.length||total>projectLimit(policy.mobile);$('cancel').hidden=!busy;$('resolution').disabled=locked;
 for(const b of $('timeline').children)b.disabled=locked;
 const size=dims();$('export-details').textContent=size?'MP4 · '+size.width+' × '+size.height+' · 30 FPS · '+fmt(total)+' · SDR, перекодирование'+(total>projectLimit(policy.mobile)?' · сократите до '+projectLimit(policy.mobile)/1000+' с':''):'Добавьте видео для монтажа.';
 $('project-info').textContent=clips.length+' фрагм. · '+fmt(total)
}
function render(){
 const track=$('timeline');track.replaceChildren();const total=timelineDuration(clips);
 for(const [i,c] of clips.entries()){
  const b=document.createElement('button');b.className='clip';b.type='button';b.style.flexGrow=String(Math.max(1,clipDuration(c)));b.style.flexBasis=Math.max(86,clipDuration(c)/1000*35)+'px';b.setAttribute('aria-label','Фрагмент '+(i+1)+' '+sources[c.source].file.name);
  const thumb=sources[c.source].thumb;if(thumb){const img=document.createElement('img');img.src=thumb;img.alt='';b.append(img)}
  const title=document.createElement('strong');title.textContent=(i+1)+'. '+sources[c.source].file.name;const info=document.createElement('span');info.textContent=(clipDuration(c)/1000).toFixed(2)+' с'+(c.mute?' · без звука':'');b.append(title,info);b.onclick=()=>{stop();setSelected(i);seek(offset(i))};track.append(b)
 }
 const show=sources.length>0;$('video-open').hidden=show;$('workspace').hidden=!show;document.body.classList.toggle('editing-video',show);
 current=Math.max(0,Math.min(current,total));syncTime();setSelected(selected)
}
function commit(next,i=selected,t=offset(i)){
 if(!next)return false;stop();undo.push(clips);if(undo.length>50)undo.shift();redo=[];clips=next;cleanResult();current=Math.min(t,timelineDuration(clips));selected=i;render();seek(current);return true
}
function restore(from,to){if(!from.length)return;stop();to.push(clips);clips=from.pop();cleanResult();current=0;selected=0;render();seek(0)}
function readyMeta(el,url){return new Promise((resolve,reject)=>{
 if(el.getAttribute('src')===url&&el.readyState>=1){resolve();return}
 let timer;function finish(e){clearTimeout(timer);el.removeEventListener('loadedmetadata',loaded);el.removeEventListener('error',failed);e?reject(e):resolve()}
 const loaded=()=>{if(el.getAttribute('src')===url&&el.readyState>=1)finish()};
 const failed=()=>{if(el.getAttribute('src')===url)finish(Error('Браузер не может открыть это видео. Попробуйте обычный SDR MP4.'))};
 el.addEventListener('loadedmetadata',loaded);el.addEventListener('error',failed);
 timer=setTimeout(()=>finish(Error('Не удалось прочитать видео за 10 секунд.')),10000);
 if(el.getAttribute('src')!==url){el.src=url;el.load()}
})}
async function inspect(file,type){
 const url=URL.createObjectURL(file),el=document.createElement('video');el.preload='auto';el.playsInline=true;el.muted=true;
 try{await readyMeta(el,url);const duration=Math.round(el.duration*1000),width=el.videoWidth,height=el.videoHeight;
  if(!Number.isFinite(duration)||duration<MIN_CLIP||duration>60050||!width||!height||width*height>1920*1080||Math.max(width,height)>1920)throw Error('Видео: 0.15–60 секунд, до 1080p.');
  // Best-effort thumbnail, bounded to 96 px; no frame upload or source resize.
  let thumb=null;
  try{
   if(el.readyState<2)await new Promise(r=>{const done=()=>{clearTimeout(timer);el.removeEventListener('loadeddata',done);r()};const timer=setTimeout(done,350);el.addEventListener('loadeddata',done,{once:true})});
   if(el.readyState>=2){const canvas=document.createElement('canvas'),k=Math.min(96/width,64/height,1);canvas.width=Math.max(1,Math.round(width*k));canvas.height=Math.max(1,Math.round(height*k));canvas.getContext('2d').drawImage(el,0,0,canvas.width,canvas.height);const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.65));if(blob)thumb=URL.createObjectURL(blob);canvas.width=canvas.height=0}
  }catch{}
  return {file,type,url,duration,width,height,thumb}
 }catch(e){URL.revokeObjectURL(url);throw e}finally{el.removeAttribute('src');el.load()}
}
async function add(files){
 if(loading||busy||!files.length)return;loading=true;stop();controls();
 const token=epoch,added=[],errors=[];let total=sources.reduce((n,s)=>n+s.file.size,0);
 for(const file of files){
  if(sources.length+added.length>=VIDEO_MAX_FILES||clips.length+added.length>=VIDEO_MAX_CLIPS){errors.push('Достигнут предел файлов.');break}
  if(total+file.size>VIDEO_MAX_BYTES){errors.push('Суммарно не больше 30 МиБ.');continue}
  try{const type=await inspectFile(file);if(!['MP4','WebM'].includes(type))throw Error('Выберите MP4/MOV или WebM.');note('Открываем '+file.name+'…');const s=await inspect(file,type);if(token!==epoch){URL.revokeObjectURL(s.url);if(s.thumb)URL.revokeObjectURL(s.thumb);return}added.push(s);total+=file.size}catch(e){errors.push(file.name+': '+e.message)}
 }
 if(token!==epoch)return;
 if(added.length){if(!sources.length)await capture.play(added);if(token!==epoch){added.forEach(s=>{URL.revokeObjectURL(s.url);if(s.thumb)URL.revokeObjectURL(s.thumb)});return}
  const before=clips.length,next=[...clips,...added.map((s,i)=>({source:sources.length+i,start:0,end:s.duration,mute:false}))];sources.push(...added);loading=false;commit(next,before,offset(before));
  note(errors.length?errors.join(' · '):'Видео добавлено. Выберите фрагмент или переместите указатель времени.')
 }else{capture.show([]);note(errors.join(' · ')||'Файл не выбран.')}
 loading=false;controls();$('video-file').value=''
}
async function seek(time,continuePlay=false){
 if(!clips.length){video.removeAttribute('src');video.load();current=0;syncTime();return}
 const p=locateClip(clips,time),c=clips[p.index],s=sources[c.source],id=++seekEpoch;
 cancelAnimationFrame(raf);raf=0;video.pause();current=Math.min(timelineDuration(clips),Math.max(0,time));setSelected(p.index);syncTime();
 try{
  await readyMeta(video,s.url);
  if(seekEpoch!==id)return;
  fitVideo();video.muted=!!c.mute;video.currentTime=Math.max(0,Math.min(video.duration-.001,p.sourceTime/1000));
  if(continuePlay&&play){await video.play();if(id===seekEpoch&&play)raf=requestAnimationFrame(tick)}
 }catch(e){if(id===seekEpoch){stop();note(e.message||'Не удалось воспроизвести видео.')}}
}
function tick(){
 if(!play||!clips.length)return;
 const c=clips[selected];if(!c){stop();return}
 const t=video.currentTime*1000;
 if(t>=c.end-8||video.ended){const target=offset(selected)+clipDuration(c);if(selected===clips.length-1){current=timelineDuration(clips);stop();syncTime()}else seek(target,true);return}
 current=offset(selected)+Math.max(0,Math.min(clipDuration(c),t-c.start));syncTime();raf=requestAnimationFrame(tick)
}
$('play').onclick=()=>{if(play){stop();return}if(!clips.length)return;play=true;$('play').textContent='❚❚';$('play').setAttribute('aria-label','Пауза');seek(current>=timelineDuration(clips)-1?0:current,true)};
$('scrub').oninput=()=>{stop();seek(Number($('scrub').value))};
$('split').onclick=()=>{const next=splitClip(clips,current);if(!next){note('Поставьте указатель внутри фрагмента, не ближе 0.15 с к краю.');return}const i=locateClip(next,current).index;commit(next,i,current)};
$('remove').onclick=()=>{const next=clips.filter((_,i)=>i!==selected);commit(next,Math.min(selected,Math.max(0,next.length-1)),offset(selected))};
function swap(step){const i=selected+step;if(i<0||i>=clips.length)return;const next=[...clips];[next[selected],next[i]]=[next[i],next[selected]];commit(next,i,timelineDuration(next.slice(0,i)))}
$('left').onclick=()=>swap(-1);$('right').onclick=()=>swap(1);
function trim(start,end){const c=clips[selected];if(!c)return;const next=trimClip(clips,selected,start,end,sources[c.source].duration);if(!next){note('Начало должно быть раньше конца минимум на 0.15 с.');return}commit(next,selected,offset(selected))}
$('trim').onclick=()=>trim(Number($('start').value)*1000,Number($('end').value)*1000);
$('start-here').onclick=()=>{const p=locateClip(clips,current);if(p?.index===selected)trim(p.sourceTime,clips[selected].end)};
$('end-here').onclick=()=>{const p=locateClip(clips,current);if(p?.index===selected)trim(clips[selected].start,p.sourceTime)};
$('mute').onchange=()=>commit(clips.map((c,i)=>i===selected?{...c,mute:$('mute').checked}:c),selected,current);
$('undo').onclick=()=>restore(undo,redo);$('redo').onclick=()=>restore(redo,undo);
function stopWorker(){worker?.terminate();worker=null;clearTimeout(workerTimer);workerTimer=null;busy=false;controls()}
$('resolution').onchange=()=>{cleanResult();controls()};
$('export').onclick=()=>{
 if(busy||loading)return;stop();cleanResult();const size=dims();
 try{validateTimeline(clips,sources.map(s=>s.duration),policy.mobile)}catch(e){note(e.message);return}
 busy=true;controls();note('Подготовка локального кодека…');
 // Do not load sources no longer referenced by the timeline.
 const used=[...new Set(clips.map(c=>c.source))],files=used.map(i=>sources[i].file),segments=clips.map(c=>({...c,source:used.indexOf(c.source)}));
 const w=new Worker(new URL('./video-edit-worker.mjs?v=0161',import.meta.url),{type:'module'});worker=w;
 workerTimer=setTimeout(()=>{if(worker===w){stopWorker();note('Экспорт превысил 120 секунд. Попробуйте более короткий ролик.')}},120000);
 w.onerror=()=>{if(worker===w){stopWorker();note('Не удалось запустить локальный кодек.')}};
 w.onmessage=({data})=>{if(worker!==w)return;if(data.progress){note(data.progress);return}stopWorker();if(data.error){note(data.error);return}const r=data.result;resultBlob=new Blob([r.bytes],{type:'video/mp4'});resultURL=URL.createObjectURL(resultBlob);$('download').href=resultURL;$('result-info').textContent=r.width+' × '+r.height+' · '+r.duration.toFixed(2)+' с · '+(resultBlob.size/MiB).toFixed(2)+' МиБ';try{$('share').hidden=!navigator.canShare?.({files:[new File([resultBlob],'zerotrace-edit.mp4',{type:'video/mp4'})]})}catch{$('share').hidden=true}$('result').hidden=false;note('MP4 готов. Исходные видео не изменены.');$('result').scrollIntoView({block:'nearest'})};
 w.postMessage({files,clips:segments,mobile:policy.mobile,...size})
};
$('cancel').onclick=()=>{stopWorker();note('Экспорт отменён. Монтаж сохранён.')};
$('share').onclick=async()=>{if(resultBlob)try{await navigator.share({files:[new File([resultBlob],'zerotrace-edit.mp4',{type:'video/mp4'})]})}catch(e){if(e.name!=='AbortError')note('Используйте кнопку «Скачать MP4».')}};
function reset(){epoch++;stop();stopWorker();video.removeAttribute('src');video.load();sources.forEach(s=>{URL.revokeObjectURL(s.url);if(s.thumb)URL.revokeObjectURL(s.thumb)});sources=[];clips=[];undo=[];redo=[];current=selected=0;loading=false;cleanResult();capture.show([]);$('resolution').value='1080';render();note('MP4, MOV, WebM · до 4 файлов · 30 МиБ суммарно')}
$('clear').onclick=reset;$('open').onclick=$('add').onclick=()=>{if(!loading&&!busy)$('video-file').click()};$('video-file').onchange=e=>add([...e.target.files]);
$('pick').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!loading&&!busy){e.preventDefault();$('video-file').click()}};
$('pick').ondragover=e=>{e.preventDefault();$('pick').classList.add('over')};$('pick').ondragleave=()=>$('pick').classList.remove('over');$('pick').ondrop=e=>{e.preventDefault();$('pick').classList.remove('over');add([...e.dataTransfer.files])};
window.addEventListener('pagehide',reset);render()
