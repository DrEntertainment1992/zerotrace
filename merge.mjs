import {detectBytes,MiB,limits} from './formats.js';
import {MERGE_TYPES,MAX_MERGE_FILE,MAX_MERGE_FILES,mergeLimits} from './merge-limits.mjs?v=013';
import {createCapture} from './capture.js?v=0155';
const $=id=>document.getElementById(id),policy=limits(),cap=mergeLimits(policy),capture=createCapture($('capture'));
let entries=[],busy=false,adding=false,worker=null,timer=null,generation=0,result=null,url=null;
let previewWorker=null,previewTimer=null,previewEntry=null;
function paintPreview(e){
 const box=e.previewNode;if(!box)return;box.replaceChildren();
 if(e.thumbnail){box.removeAttribute('aria-label');const image=document.createElement('img');image.alt='Миниатюра '+e.file.name;image.src=e.thumbnail;box.append(image)}
 else {box.textContent=e.type==='PDF'?'PDF':e.previewFailed?'Фото':'…';box.setAttribute('aria-label',e.type==='PDF'?'Документ PDF':e.previewFailed?'Нет миниатюры':'Загрузка миниатюры')}
}
function stopPreviews(){clearTimeout(previewTimer);previewTimer=null;previewWorker?.terminate();previewWorker=null;previewEntry=null}
function releasePreview(e){if(e.thumbnail)URL.revokeObjectURL(e.thumbnail);e.thumbnail=null;e.previewNode=null}
function nextPreview(){
 if(busy||adding||previewEntry)return;
 const e=entries.find(x=>x.type!=='PDF'&&!x.thumbnail&&!x.previewFailed);if(!e){stopPreviews();return}
 previewEntry=e;
 const done=(blob)=>{
  clearTimeout(previewTimer);previewTimer=null;previewEntry=null;
  if(entries.includes(e)){if(blob instanceof Blob&&blob.size>0&&blob.size<=1024**2){e.thumbnail=URL.createObjectURL(blob)}else e.previewFailed=true;paintPreview(e)}
  nextPreview();
 };
 try{
  if(!previewWorker)previewWorker=new Worker(new URL('./merge-thumb-worker.mjs?v=0131',import.meta.url),{type:'module'});
  const w=previewWorker;
  w.onmessage=({data})=>{if(previewWorker===w&&previewEntry===e)done(data.blob)};
  w.onerror=()=>{if(previewWorker===w&&previewEntry===e){stopPreviews();done(null)}};
  previewTimer=setTimeout(()=>{if(previewWorker===w&&previewEntry===e){stopPreviews();done(null)}},30000);
  w.postMessage({file:e.file,policy});
 }catch{stopPreviews();done(null)}
}
const size=n=>n<MiB?Math.max(1,Math.round(n/1024))+' КиБ':(n/MiB).toFixed(2)+' МиБ';
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error)}
function invalidate(){if(url)URL.revokeObjectURL(url);url=null;result=null;$('result').hidden=true;$('download').removeAttribute('href');$('share').hidden=true}
function button(text,label,action,disabled=false,cls=''){const b=document.createElement('button');b.type='button';b.textContent=text;b.title=label;b.setAttribute('aria-label',label);b.disabled=disabled;b.className=cls;b.onclick=action;return b}
function render(animate=0){
 const locked=busy||adding,n=entries.length,total=entries.reduce((s,e)=>s+e.file.size,0);
 $('pick').setAttribute('aria-disabled',String(locked));$('files').disabled=locked;$('run').disabled=locked;$('clear').disabled=locked;$('output-name').disabled=locked;$('queue-info').hidden=!n;$('queue').hidden=!n;$('order-hint').hidden=n<2;$('name-row').hidden=!n;$('queue-total').textContent=n+' / '+MAX_MERGE_FILES+' · '+size(total);
 const li=$('queue');li.replaceChildren();
 entries.forEach((e,i)=>{
  const row=document.createElement('li');row.className='merge-row';const num=document.createElement('span');num.className='merge-number';num.textContent=String(i+1);
  const thumb=document.createElement('span');thumb.className='merge-thumb';e.previewNode=thumb;paintPreview(e);
  const title=document.createElement('div');title.className='merge-label';const strong=document.createElement('strong');strong.textContent=e.file.name;const meta=document.createElement('small');meta.textContent=e.type+' · '+size(e.file.size);title.append(strong,meta);
  const moves=document.createElement('div');moves.className='merge-moves';
  moves.append(button('↑','Выше: '+e.file.name,()=>move(i,-1),locked||i===0),button('↓','Ниже: '+e.file.name,()=>move(i,1),locked||i===n-1),button('×','Удалить: '+e.file.name,()=>remove(i),locked,'remove'));
  row.append(num,thumb,title,moves);li.append(row);
 });
 capture.show(entries);if(animate)capture.animateAdded(animate);nextPreview();
}
function move(i,d){if(busy||adding||i+d<0||i+d>=entries.length)return;invalidate();[entries[i],entries[i+d]]=[entries[i+d],entries[i]];render();status('Порядок изменён')}
function remove(i){if(busy||adding)return;invalidate();const [removed]=entries.splice(i,1);if(previewEntry===removed)stopPreviews();releasePreview(removed);render();status(entries.length>=2?'Готово к объединению':'Выберите минимум два файла')}
async function add(files){
 if(busy||adding)return;adding=true;invalidate();render();const gen=generation;let added=0,errors=[],total=entries.reduce((s,e)=>s+e.file.size,0);
 try{
  for(const file of files){
   if(gen!==generation)return;
   if(entries.length>=MAX_MERGE_FILES){errors.push('Достигнут предел 20 файлов');break}
   if(!file.size||file.size>MAX_MERGE_FILE||total+file.size>cap.input){errors.push(file.name+': превышен предел размера');continue}
   try{const b=new Uint8Array(await file.slice(0,16384).arrayBuffer());if(gen!==generation)return;const type=detectBytes(b,'');if(!MERGE_TYPES.has(type))throw Error('Формат не поддерживается');entries.push({file,type});added++;total+=file.size}
   catch(e){errors.push(file.name+': '+e.message)}
  }
 }finally{if(gen===generation){adding=false;render(added);status(errors.length?errors.slice(0,3).join(' · '):entries.length>=2?'Расставьте файлы в нужном порядке':'Добавьте ещё один файл',!!errors.length)}}
}
function name(){const s=$('output-name').value.trim().replace(/\.pdf$/i,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);return (s||'merged')+'.pdf'}
function showResult(r){result=new Blob([r.bytes],{type:'application/pdf'});url=URL.createObjectURL(result);$('download').href=url;$('download').download=name();$('result-title').textContent=name();const defaults=r.parts.filter(p=>p.metadata&&!p.metadata.sourceDpi).length;$('result-info').textContent=r.pages+' стр. · '+size(result.size)+' · '+entries.length+' файлов'+(defaults?' · '+defaults+' изображ. без DPI: 96 DPI':'')+(r.engine==='blood-pdf-merge'?' · Blood: страницы и потоки проверены':'');$('result').hidden=false;try{$('share').hidden=!(navigator.canShare?.({files:[new File([result],name(),{type:'application/pdf'})]}))}catch{}status('Документ готов. Можно скачать.')}
function finish(error,r){
 if(!busy)return;busy=false;worker?.terminate();worker=null;clearTimeout(timer);timer=null;$('cancel').hidden=true;$('progress').hidden=true;render();
 if(error)status(error,true);else showResult(r);
}
$('run').onclick=()=>{
 if(busy||adding)return;if(entries.length<2){$('files').click();return}invalidate();busy=true;stopPreviews();render();$('progress').hidden=false;$('progress').value=0;$('cancel').hidden=false;status('Подготавливаем файлы…');
 const gen=++generation;
 try{
  worker=new Worker(new URL('./merge-worker.mjs?v=0225',import.meta.url),{type:'module'});
  worker.onmessage=({data:r})=>{if(gen!==generation||!busy)return;if(r.progress){const p=r.progress;$('progress').value=p.index/p.total;status(p.index===p.total?'Сохраняем PDF…':(p.index+1)+' / '+p.total+' · '+p.name);return}finish(r.error,r)};
  worker.onerror=()=>{if(gen===generation)finish('Не удалось запустить локальный обработчик')};
  timer=setTimeout(()=>{if(gen===generation)finish('Превышено время объединения, попробуйте меньший набор файлов')},120000);
  worker.postMessage({files:entries.map(e=>e.file),policy});
 }catch(e){finish(e.message)}
};
$('cancel').onclick=()=>{generation++;finish('Объединение отменено')};
$('clear').onclick=()=>{if(busy||adding)return;stopPreviews();entries.forEach(releasePreview);entries=[];invalidate();render();status('Выберите минимум два файла')};
$('files').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';if(files.length)add(files)};
$('pick').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!busy&&!adding){e.preventDefault();$('files').click()}};
$('pick').ondragover=e=>{e.preventDefault();if(!busy&&!adding)$('pick').classList.add('over')};
$('pick').ondragleave=()=>$('pick').classList.remove('over');
$('pick').ondrop=e=>{e.preventDefault();$('pick').classList.remove('over');add(Array.from(e.dataTransfer.files))};
$('output-name').oninput=()=>{if(result){$('download').download=name();$('result-title').textContent=name()}};
$('share').onclick=async()=>{if(!result)return;try{await navigator.share({files:[new File([result],name(),{type:'application/pdf'})]})}catch(e){if(e.name!=='AbortError')status('Не удалось поделиться. Используйте «Скачать PDF».',true)}};
window.addEventListener('pagehide',()=>{generation++;worker?.terminate();clearTimeout(timer);invalidate();stopPreviews();entries.forEach(releasePreview);entries=[];capture.cancel()});
render();
