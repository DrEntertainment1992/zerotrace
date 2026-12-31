import {createArchiveMotion} from './archive-motion.js?v=0131';
const $=id=>document.getElementById(id);
const MiB=1024**2, maxFile=30*MiB;
const motion=createArchiveMotion(document.querySelector('.archive-art'));
const svgNS='http://www.w3.org/2000/svg';
function icon(id){const s=document.createElementNS(svgNS,'svg'),u=document.createElementNS(svgNS,'use');u.setAttribute('href','#'+id);s.append(u);s.setAttribute('aria-hidden','true');return s}
function elt(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function size(n){return n<1024?n+' Б':n<MiB?(n/1024).toFixed(1)+' КиБ':(n/MiB).toFixed(2)+' МиБ'}
let worker=null,request=0,pending=null,generation=0,selection=0;
let entries=[],folder='',prepared=null,url=null,imageURL=null;
function note(msg){$('message').textContent=msg}
function stopWorker(){if(pending){clearTimeout(pending.timer);pending.reject(Error('Чтение отменено'));pending=null}worker?.terminate();worker=null}
function ask(action,data){
 if(!worker){
  worker=new Worker(new URL('./archive-worker.js?v=010',import.meta.url),{type:'module'});
  worker.onmessage=({data:r})=>{if(!pending||r.id!==pending.id)return;const p=pending;pending=null;clearTimeout(p.timer);r.error?p.reject(Error(r.error)):p.resolve(r)};
  worker.onerror=()=>{stopWorker();reset('Ошибка рабочего потока ZIP. Откройте архив снова.')};
 }
 if(pending)return Promise.reject(Error('Дождитесь окончания чтения'));
 const id=++request;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{stopWorker();reset('Превышено время чтения. Откройте архив снова.')},20000);
  pending={id,resolve,reject,timer};worker.postMessage({id,action,...data});
 });
}
function clearPreview(){
 selection++;prepared=null;
 $('preview-area').replaceChildren();$('download').hidden=true;$('download').removeAttribute('href');$('download').removeAttribute('download');$('share').hidden=true;
 if(url){URL.revokeObjectURL(url);url=null}
 if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null}
 $('preview').hidden=true;
}
function reset(msg='До 30 МиБ · файлы остаются на устройстве'){
 generation++;motion.cancel();stopWorker();entries=[];folder='';clearPreview();$('empty').hidden=false;$('browser').hidden=true;$('file-list').replaceChildren();$('breadcrumbs').replaceChildren();$('choose-text').textContent='+ Открыть ZIP';note(msg)
}
function navigate(path){
 clearPreview();folder=path;render();
}
function render(){
 const nav=$('breadcrumbs');nav.replaceChildren();
 const root=elt('button','','Архив');root.type='button';root.onclick=()=>navigate('');nav.append(root);
 let path='';
 if(folder)for(const part of folder.split('/')){
  nav.append(elt('span','','/'));path+=(path?'/':'')+part;const dest=path;
  const b=elt('button','',part);b.type='button';b.onclick=()=>navigate(dest);nav.append(b);
 }
 const prefix=folder?folder+'/':'';
 const list=$('file-list');list.replaceChildren();
 const children=entries.filter(e=>e.path.startsWith(prefix)&&!e.path.slice(prefix.length).includes('/')).sort((a,b)=>Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name,'ru'));
 if(!children.length)list.append(elt('div','empty-folder','Папка пуста'));
 for(const item of children){
  const btn=elt('button','entry');btn.type='button';btn.append(icon(item.directory?'folder':'fileicon'));
  const info=elt('span','entry-info');info.append(elt('strong','',item.name),elt('small','',item.directory?'Папка':size(item.size)));btn.append(info,icon('chev'));btn.onclick=()=>item.directory?navigate(item.path):choose(item);list.append(btn);
 }
}
async function open(file){
 reset('Читаем каталог ZIP…');const token=generation;
 if(!file||file.size>maxFile||file.size<22){note('Выберите ZIP размером до 30 МиБ.');return}
 const animation=motion.play();
 try{
  const {entries:result}=await ask('open',{file});
  if(token!==generation)return;
  entries=result;
  const files=entries.filter(e=>!e.directory);
  $('archive-name').textContent=file.name;
  $('archive-summary').textContent=files.length+' файлов · '+size(files.reduce((a,e)=>a+e.size,0))+' после распаковки';
  // Let the opening stage finish at its original screen position. The ZIP
  // worker already reads in parallel; the catalogue never interrupts the motion.
  await animation;
  if(token!==generation)return;
  $('empty').hidden=true;$('browser').hidden=false;$('choose-text').textContent='Открыть другой ZIP';
  motion.reveal($('browser'));
  note('Архив открыт. Выберите папку или файл.');render();
 }catch(e){if(token===generation)reset(e.message)}
}
async function choose(item){
 if(pending){note('Дождитесь окончания чтения файла.');return}
 clearPreview();
 const token=generation,selected=selection;
 $('preview').hidden=false;$('preview-name').textContent=item.name;$('preview-size').textContent=size(item.size);
 $('preview-status').textContent='Извлекаем выбранный файл…';
 try{
  const {bytes,preview}=await ask('read',{index:item.index,name:item.name});
  if(token!==generation||selected!==selection)return;
  const blob=new Blob([bytes],{type:'application/octet-stream'});prepared={blob,name:item.name};
  url=URL.createObjectURL(blob);const download=$('download');download.href=url;download.download=item.name;download.hidden=false;
  // Only an explicit tap opens the native share sheet, when supported.
  if(typeof navigator.share==='function'&&typeof navigator.canShare==='function'){
   try{$('share').hidden=!navigator.canShare({files:[new File([blob],item.name,{type:blob.type})]})}catch{}
  }
  $('preview-status').textContent='Готово · CRC32 проверена';note('Файл готов к скачиванию.');
  if(preview.kind==='text')$('preview-area').append(elt('pre','',preview.content));
  else if(preview.kind==='image'){
   const src=URL.createObjectURL(new Blob([bytes],{type:preview.mime}));imageURL=src;
   const img=elt('img');img.alt='Предпросмотр '+item.name;
   img.onload=()=>URL.revokeObjectURL(src);
   img.onerror=()=>{URL.revokeObjectURL(src);img.remove()};
   img.src=src;$('preview-area').append(img);
  }else $('preview-area').append(elt('p','hint','Предпросмотр этого формата не поддерживается. Можно скачать оригинал.'));
  $('preview').scrollIntoView({block:'nearest'});
 }catch(e){if(token===generation&&selected===selection){$('preview-status').textContent=e.message;note('Файл не извлечён.')}}
}
$('share').onclick=async()=>{
 if(!prepared)return;
 try{await navigator.share({files:[new File([prepared.blob],prepared.name,{type:prepared.blob.type})]})}
 catch(e){if(e.name!=='AbortError')note('Не удалось открыть «Поделиться». Используйте «Скачать файл».')}
};
$('zip-file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)open(file)};
$('zip-drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('zip-file').click()}};
$('zip-drop').ondragover=e=>{e.preventDefault();$('zip-drop').classList.add('over')};
$('zip-drop').ondragleave=()=>$('zip-drop').classList.remove('over');
$('zip-drop').ondrop=e=>{e.preventDefault();$('zip-drop').classList.remove('over');if(e.dataTransfer.files.length===1)open(e.dataTransfer.files[0]);else note('Выберите один ZIP-архив.')};
$('clear-archive').onclick=()=>reset();
$('close-preview').onclick=()=>clearPreview();
window.addEventListener('pagehide',()=>reset());
