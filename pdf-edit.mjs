import {hitText,placeText,applyTextHistory,textHandles,hitTextHandle,resizeText,MIN_TEXT_SIZE,MAX_TEXT_SIZE} from './text-objects.mjs?v=0156';
import {pixelRect,clampMove,MAX_MOVES} from './photo-move.mjs?v=0151';
import {paintLayerPreview,strokeSelection} from './photo-move-ui.mjs?v=0151';
import {createCapture} from './capture.js?v=0155';
import {limits,MiB,detectBytes,imageInfo,planSize} from './formats.js';
import {describePhotoError,photoHeader} from './photo-diagnostic.mjs?v=0152';
import {parsePNG,labelSDR} from './png-depth.mjs?v=0152';
import {PackedCMapReaderFactory,PackedStandardFontDataFactory} from './pdf-resources.js';
import {MAX_INPUT,MAX_OPS,inspectEditable,rectangle,paintOperations,exportEditedPDF} from './pdf-edit-core.mjs?v=0156';
const $=id=>document.getElementById(id),policy=limits(),capture=createCapture($('capture'));
let source=null,doc=null,task=null,bytes=null,file=null,index=0,zoom=1,mode='pan',view=null,renderJob=null,epoch=0,busy=false,opening=false,gesture=null,ready=false,url=null,result=null,fontBytes=null;
const operations=new Map(),undos=[],redos=[];
let selectedText=-1,lastPointer=matchMedia("(pointer: coarse)").matches?"touch":"mouse";
const measureCanvas=document.createElement('canvas'),measureCtx=measureCanvas.getContext('2d');
function measureText(t,size){measureCtx.font=size+'px EditorSans, sans-serif';return measureCtx.measureText(t).width}
let pdfjs,photo=null,photoImage=null,photoWorker=null,photoPending=null,pendingHDR=null,selection=null,floating=null,selectionPan=false;
const supportedPhotos=new Set(['PNG','JPEG','HEIC','AVIF','BMP','TIFF']);
function stopPhotoWorker(){if(photoPending){clearTimeout(photoPending.timer);photoPending.reject(new DOMException('Отменено','AbortError'));photoPending=null}photoWorker?.terminate();photoWorker=null}
function photoRequest(message,transfers=[]){stopPhotoWorker();return new Promise((resolve,reject)=>{const w=new Worker(new URL('./photo-edit-worker.mjs?v=0152',import.meta.url),{type:'module'});photoWorker=w;const end=(error,result)=>{if(photoWorker!==w)return;clearTimeout(photoPending.timer);photoPending=null;photoWorker=null;w.terminate();error?reject(error):resolve(result)};photoPending={reject,timer:setTimeout(()=>end(Error('Обработка изображения превысила лимит времени')),60000)};w.onmessage=({data:r})=>end(r.error?Object.assign(Error(r.error),{canSDR:!!r.canSDR}):null,r);w.onerror=()=>end(Error('Не запустился локальный кодек изображения'));w.postMessage({...message,mobile:policy.mobile},transfers)})}
function setPhotoMode(on){$('editor').classList.toggle('photo-mode',on);$('tool-select').hidden=!on;$('tool-patch').hidden=!on;$('photo-format').querySelector('[value=PDF]').disabled=!!photo?.cicp&&!photo?.metadata.iccPresent;$('photo-hint').textContent=photo?.hdr?'HDR: PNG сохраняет высокую разрядность, цветовое пространство и HDR-передачу яркости. Предпросмотр зависит от экрана. PDF с исходным ICC хранит HDR PNG во вложениях; отображение зависит от просмотрщика.':photo?.cicp?'16-битный PNG сохраняет исходное цветовое кодирование; PDF для этого профиля пока недоступен.':photo?.depth16?'PNG и PDF сохраняют 16-битные пиксели; исходное разрешение не уменьшается.':photo?.sdrCopy?'SDR-копия: 8 бит, профиль sRGB, исходный HDR не изменён. Разрешение сохранено.':'Исходное разрешение, DPI и совместимый RGB-профиль сохраняются. Если DPI отсутствует, для PDF используется 96 DPI.';$('export-options').hidden=on;$('photo-options').hidden=!on;$('size-unit').textContent=on?'пкс':'пт';$('text-size').value=on?'32':'12';$('photo-format').value='PNG';$('save').textContent=on?'Сохранить PNG':'Сохранить PDF';$('download').textContent=on?'Скачать PNG':'Скачать PDF'}
async function nativeSDR(raw,type,token){
 const info=imageInfo(raw,type);planSize(info,{},policy);const mime={PNG:'image/png',JPEG:'image/jpeg',HEIC:'image/heic',AVIF:'image/avif',TIFF:'image/tiff',BMP:'image/bmp'}[type];const u=URL.createObjectURL(new Blob([raw],{type:mime}));let im,c;try{im=new Image();im.src=u;try{await im.decode()}catch{throw Error('Браузер не декодирует этот HDR-файл. На iPhone используйте «Снимок экрана → SDR» или выберите снимок из «Фото».')}checkOpen(token);planSize({width:im.naturalWidth,height:im.naturalHeight},{},policy);c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const ctx=c.getContext('2d',{alpha:true,colorSpace:'srgb'});ctx.drawImage(im,0,0);const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)throw Error('Не удалось создать SDR-копию');const original=type==='PNG'&&c.width===info.width&&c.height===info.height?parsePNG(raw):null;const output=labelSDR(new Uint8Array(await blob.arrayBuffer()),original);checkOpen(token);return output}finally{URL.revokeObjectURL(u);if(c)clearCanvas(c);if(im)im.src=''}}
async function openPhoto(raw,f,token,allowSDR,type){let sdrCopy=false;if(allowSDR){raw=await nativeSDR(raw,type,token);sdrCopy=true}const decoded=await photoRequest({action:'open',input:raw.buffer},[raw.buffer]);checkOpen(token);photo={...decoded,sdrCopy};const blob=new Blob([decoded.bytes],{type:'image/png'}),u=URL.createObjectURL(blob);try{const image=new Image();image.src=u;await image.decode();checkOpen(token);if(image.naturalWidth!==decoded.width||image.naturalHeight!==decoded.height)throw Error('Размер изображения не совпал');photoImage=image}finally{URL.revokeObjectURL(u)}file=f;index=0;zoom=1;mode='pan';$('file-name').textContent=f.name;$('file-info').textContent=photo.width+' × '+photo.height+' · '+(sdrCopy?'SDR 8 бит':photo.sourceType);$('page').replaceChildren(new Option('1','0'));setPhotoMode(true)}

function note(msg,error=false){$('status').textContent=msg;$('status').classList.toggle('error',error)}
function cleanResult(){if(url)URL.revokeObjectURL(url);url=null;result=null;$('result').hidden=true;$('download').removeAttribute('href')}
function ops(){return operations.get(index)||[]}
function checkOpen(token){if(token!==epoch)throw new DOMException('Отменено','AbortError')}
function clearCanvas(c){c.width=c.height=0}
async function reset(){selectText(-1,true);epoch++;pendingHDR=null;selection=floating=null;selectionPan=false;mode='pan';$('select-options').hidden=true;$('hdr-choice').hidden=true;$('hdr-diagnostic').value='';$('copy-hdr-diagnostic').textContent='Скопировать диагностику';ready=false;opening=false;busy=false;gesture=null;renderJob?.cancel();renderJob=null;const old=task;task=null;doc=null;source=null;bytes=null;file=null;stopPhotoWorker();if(photoImage)photoImage.src='';photoImage=null;photo=null;setPhotoMode(false);operations.clear();undos.length=redos.length=0;cleanResult();capture.cancel();capture.show([]);clearCanvas($('page-canvas'));clearCanvas($('marks'));$('editor').hidden=true;$('open-area').hidden=false;$('pdf-file').disabled=false;$('edit-open').disabled=false;$('photo-file').disabled=false;$('pick-photo').setAttribute('aria-disabled','false');$('export-progress').hidden=true;$('cancel').hidden=true;if(old)await old.destroy().catch(()=>{});}
async function font(){if(!fontBytes){const r=await fetch(new URL('./vendor/pdf-editor/editor-sans.ttf',import.meta.url),{credentials:'omit',cache:'force-cache'});if(!r.ok)throw Error('Шрифт не загрузился');fontBytes=new Uint8Array(await r.arrayBuffer());await document.fonts.load('16px EditorSans')}return fontBytes}
async function open(f,allowSDR=false){if(opening||busy||!f)return;await reset();const token=epoch;opening=true;$('pdf-file').disabled=true;$('edit-open').disabled=true;$('photo-file').disabled=true;$('pick-photo').setAttribute('aria-disabled','true');note('Открываем файл…');let header=null;try{
 if(f.size>MAX_INPUT||f.size<6)throw Error('Выберите PDF или изображение до 20 МиБ');const raw=new Uint8Array(await f.arrayBuffer());checkOpen(token);const type=detectBytes(raw,'');header=type==='PDF'?null:photoHeader(raw,type);if(type!=='PDF'&&!supportedPhotos.has(type))throw Error('Выберите PDF, PNG, JPEG, HEIC, AVIF, BMP или TIFF');
 const captureDone=capture.play([{type}]);
 if(type!=='PDF'){note('Подготавливаем фото в исходном разрешении…');await Promise.all([font(),openPhoto(raw,f,token,allowSDR,type)]);checkOpen(token)}
 else{source=await inspectEditable(raw);checkOpen(token);bytes=raw;file=f;
 if(!pdfjs){pdfjs=await import('./vendor/pdfjs/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href}
 await font();checkOpen(token);
 task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,enableXfa:false,useWasm:false,stopAtErrors:true,disableAutoFetch:true,disableStream:true,disableRange:true,CMapReaderFactory:PackedCMapReaderFactory,StandardFontDataFactory:PackedStandardFontDataFactory,useWorkerFetch:false,cMapPacked:true});
 doc=await task.promise;checkOpen(token);if(doc.numPages!==source.getPageCount())throw Error('Не удалось согласовать число страниц');
 index=0;zoom=1;mode='pan';$('file-name').textContent=f.name;$('file-info').textContent=doc.numPages+' стр. · '+(f.size<MiB?Math.max(1,Math.round(f.size/1024))+' КиБ':(f.size/MiB).toFixed(2)+' МиБ');$('page').replaceChildren();for(let i=1;i<=doc.numPages;i++){$('page').append(new Option(String(i),String(i-1)))}setPhotoMode(false)}
 await captureDone;checkOpen(token);$('open-area').hidden=true;$('editor').hidden=false;await renderPage();checkOpen(token);opening=false;setMode('pan');note(photo?(photo.sdrCopy?'SDR-копия открыта. Выберите текст или ластик.':'Фото открыто. Выберите текст или ластик.'):'Документ открыт. Выберите текст или ластик.');
 }catch(e){if(token===epoch){await reset();note(e.message||'Не удалось открыть файл',true);if(e.canSDR&&!allowSDR){pendingHDR=f;$('hdr-diagnostic').value=describePhotoError(header,f.size,policy.mobile,e.message);$('hdr-choice').hidden=false;}}}}
function updateControls(){const locked=busy||!ready;$('prev').disabled=locked||index===0;$('next').disabled=locked||!doc||index>=doc.numPages-1;$('page').disabled=locked||!!photo;$('zoom-out').disabled=locked||zoom<=1;$('zoom-in').disabled=locked||zoom>=4;$('zoom-fit').disabled=locked;$('zoom-fit').textContent=Math.round(zoom*100)+'%';$('undo').disabled=locked||!undos.length;$('redo').disabled=locked||!redos.length;$('save').disabled=locked||!undos.length||!!floating;$('close').disabled=busy;for(const t of ['pan','text','erase','select','patch'])$('tool-'+t).disabled=locked;for(const id of ['new-label','new-text','text-size','text-color','erase-color','white','black','dpi','photo-format'])$(id).disabled=busy;}
const isRegionMode=m=>m==='select'||m==='patch';
function setMode(m){if(isRegionMode(m)&&!photo)return;if(m!==mode)selectText(-1,true);if(m!==mode||!isRegionMode(m)){selection=floating=null}selectionPan=false;mode=m;gesture=null;$('marks').style.cursor='';for(const t of ['pan','text','erase','select','patch']){$('tool-'+t).classList.toggle('selected',t===m);$('tool-'+t).setAttribute('aria-pressed',String(t===m))}$('text-options').hidden=m!=='text';$('erase-options').hidden=m!=='erase';$('select-options').hidden=!isRegionMode(m);$('move-actions').hidden=m==='patch';$('patch-options').hidden=m!=='patch';$('marks').classList.toggle('editing',m!=='pan'&&ready&&!busy);$('guide').textContent=m==='text'?'Выберите надпись: перетащите её или измените размер за угол рамки.':m==='erase'?'Выделите прямоугольник пальцем. Цвет заполнения можно изменить.':m==='patch'?'Обведите надпись или дефект, затем перетащите рамку на похожий чистый фон.':m==='select'?'Выделите область, выберите копирование или вырезание и перетяните слой пальцем.':'Прокручивайте страницу или используйте + и −. Выберите инструмент для правки.';redraw();updateControls()}
async function renderPage(){if(photo&&photoImage){ready=false;gesture=null;updateControls();const base={width:photo.width,height:photo.height},fit=Math.max(100,$('viewport').clientWidth-14)/base.width,cssScale=Math.min(1.7,fit)*zoom,cssW=Math.round(base.width*cssScale),cssH=Math.round(base.height*cssScale),scale=Math.min(cssScale*Math.min(devicePixelRatio||1,2),Math.sqrt((policy.mobile?4000000:8000000)/(base.width*base.height)),8192/base.width,8192/base.height);const target=$('page-canvas');target.width=Math.max(1,Math.ceil(base.width*scale));target.height=Math.max(1,Math.ceil(base.height*scale));const ctx=target.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,target.width,target.height);ctx.drawImage(photoImage,0,0,target.width,target.height);$('paper').style.width=cssW+'px';$('paper').style.height=cssH+'px';$('marks').width=target.width;$('marks').height=target.height;view=base;ready=true;$('marks').classList.toggle('editing',mode!=='pan'&&!selectionPan&&!busy);redraw();updateControls();return}if(!doc)return;ready=false;gesture=null;updateControls();$('marks').classList.remove('editing');const token=epoch,old=renderJob;if(old){old.cancel();try{await old.promise}catch{}}const desired=index,desiredZoom=zoom;let page;try{
 page=await doc.getPage(index+1);if(token!==epoch||index!==desired||zoom!==desiredZoom)return;
 const base=page.getViewport({scale:1});if(!Number.isFinite(base.width)||!Number.isFinite(base.height)||base.width<1||base.height<1||base.width>20000||base.height>20000)throw Error('Размер страницы превышает предел редактора');const fit=Math.max(100,$('viewport').clientWidth-14)/base.width,cssScale=Math.min(1.7,fit)*zoom,cssW=Math.round(base.width*cssScale),cssH=Math.round(base.height*cssScale);let scale=cssScale*Math.min(devicePixelRatio||1,2);scale=Math.min(scale,Math.sqrt((policy.mobile?4000000:8000000)/(base.width*base.height)),8192/base.width,8192/base.height);
 const v=page.getViewport({scale}),temp=document.createElement('canvas');temp.width=Math.ceil(v.width);temp.height=Math.ceil(v.height);const job=page.render({canvasContext:temp.getContext('2d',{alpha:false}),viewport:v,background:'#fff'});renderJob=job;await job.promise;if(token!==epoch||index!==desired||zoom!==desiredZoom||renderJob!==job){clearCanvas(temp);return}
 const target=$('page-canvas');target.width=temp.width;target.height=temp.height;target.getContext('2d',{alpha:false}).drawImage(temp,0,0);clearCanvas(temp);$('paper').style.width=cssW+'px';$('paper').style.height=cssH+'px';$('marks').width=target.width;$('marks').height=target.height;view=base;ready=true;renderJob=null;$('page').value=String(index);$('marks').classList.toggle('editing',mode!=='pan'&&!selectionPan&&!busy);redraw();updateControls();
 }catch(e){if(e.name!=='RenderingCancelledException'&&token===epoch){note('Ошибка отрисовки страницы: '+e.message,true);throw e}}finally{page?.cleanup()}}
function selectionControls(){
 const active=!!photo&&isRegionMode(mode)&&ready&&!busy;$('scroll-region').disabled=!active;$('scroll-region').setAttribute('aria-pressed',String(selectionPan));$('scroll-region').classList.toggle('selected',selectionPan);$('copy-region').disabled=!active||!selection||!!floating;$('cut-region').disabled=!active||!selection||!!floating;$('apply-region').disabled=!active||!floating;$('cancel-region').disabled=!active||!selection&&!floating;
 $('selection-status').textContent=selectionPan?'Прокрутите изображение, затем выключите прокрутку.':floating?(floating.patch?'Потяните рамку на чистый участок. Исходная область заполняется. Затем «Применить».':'Перетащите слой или коснитесь нового места. Затем «Применить».'):mode==='patch'?'Выделите участок с небольшим запасом вокруг дефекта.':selection?'Область '+selection.w+' × '+selection.h+' px. Копировать или вырезать?':'Выделите прямоугольник пальцем. Фрагмент переносится без масштабирования.';
}
function redraw(){const c=$('marks');selectionControls();if(!view||!c.width||!c.height)return;const ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);const sx=c.width/view.width,sy=c.height/view.height;
 const list=gesture?.textPreview?ops().map((o,i)=>i===gesture.slot?gesture.textPreview:o):ops();if(photo&&(floating||list.some(o=>o.type==='move')))paintLayerPreview(ctx,$('page-canvas'),list,floating,sx,sy);else paintOperations(ctx,list,sx,sy);
 if(mode==='text'&&selectedText>=0&&list[selectedText]?.type==='text'){
  const box=c.getBoundingClientRect(),rx=box.width/view.width,ry=box.height/view.height;
  const {frame,handles}=textHandles(list[selectedText],measureText,rx,ry,view.width,view.height,lastPointer==='touch');
  strokeSelection(ctx,frame,sx,sy);
  const half=lastPointer==='touch'?6:4,hw=half*c.width/box.width,hh=half*c.height/box.height;
  ctx.save();ctx.fillStyle='#fff';ctx.strokeStyle='#287bd1';ctx.lineWidth=Math.max(1,c.width/box.width);
  for(const h of handles){ctx.fillRect(h.x*sx-hw,h.y*sy-hh,2*hw,2*hh);ctx.strokeRect(h.x*sx-hw,h.y*sy-hh,2*hw,2*hh)}
  ctx.restore();
 }
 if(isRegionMode(mode)){if(floating?.patch)strokeSelection(ctx,{x:floating.x,y:floating.y,w:floating.w,h:floating.h},sx,sy);let r=floating?{x:floating.dx,y:floating.dy,w:floating.w,h:floating.h}:gesture?.current?pixelRect(gesture.start,gesture.current,view.width,view.height):selection;if(r)strokeSelection(ctx,r,sx,sy)}
 if(gesture?.current&&mode==='erase'){const r=rectangle(gesture.start,gesture.current);ctx.save();ctx.scale(sx,sy);ctx.globalAlpha=.6;ctx.fillStyle=$('erase-color').value;ctx.fillRect(r.x,r.y,r.w,r.h);ctx.globalAlpha=1;ctx.strokeStyle='#287bd1';ctx.lineWidth=1.5/sx;ctx.setLineDash([4/sx,3/sx]);ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.restore()}}
function point(e){const r=$('marks').getBoundingClientRect();return {x:Math.min(view.width,Math.max(0,(e.clientX-r.left)*view.width/r.width)),y:Math.min(view.height,Math.max(0,(e.clientY-r.top)*view.height/r.height))}}
function recordEdit(entry){
 if(undos.length>=MAX_OPS){note('Достигнут предел 200 действий',true);return false}
 const list=ops();applyTextHistory(list,entry);operations.set(index,list);undos.push({index,...entry});redos.length=0;cleanResult();redraw();updateControls();note('Правок: '+undos.length);return true
}
function addOp(o){return recordEdit({o})}
function selectText(i,clearDraft=false){
 selectedText=i;const o=ops()[i],active=o?.type==='text';
 if(active){$('new-text').value=o.text;$('text-size').value=String(o.size);$('text-color').value=o.color}
 else if(clearDraft)$('new-text').value='';
 $('text-label').textContent=active?'Выбранная надпись':'Новый текст';
 $('text-selection-note').textContent=active?'Перетащите надпись или потяните за угол рамки.':'Коснитесь страницы или выберите готовую надпись.';
 $('new-label').disabled=busy;
}
function editSelected(changes){
 const before=ops()[selectedText];if(!ready||busy||mode!=='text'||before?.type!=='text')return;
 const proposed={...before,...changes};
 if(!proposed.text.trim()){selectText(selectedText);return}
 const after=placeText(proposed,proposed.x,proposed.y,view.width,view.height,measureText);
 if(['x','y','size','color','text'].every(k=>before[k]===after[k]))return;
 if(!recordEdit({slot:selectedText,before,o:after}))selectText(selectedText);
}
$('new-label').onclick=()=>{selectText(-1,true);redraw();$('new-text').focus()};
function inputSize(){const field=$('text-size'),value=Number(field.value);const size=Math.min(MAX_TEXT_SIZE,Math.max(MIN_TEXT_SIZE,Math.round(Number.isFinite(value)&&value>0?value:ops()[selectedText]?.size||12)));field.value=String(size);return size}
$('text-size').onchange=()=>editSelected({size:inputSize()});
$('text-color').onchange=()=>editSelected({color:$('text-color').value});
$('new-text').onchange=()=>editSelected({text:$('new-text').value.trim()});
const marks=$('marks');
function currentHandle(p,touch=false){
 const o=ops()[selectedText];if(o?.type!=='text')return null;
 const r=marks.getBoundingClientRect(),sx=r.width/view.width,sy=r.height/view.height;
 return hitTextHandle(textHandles(o,measureText,sx,sy,view.width,view.height,touch).handles,p,sx,sy,touch);
}
marks.addEventListener('pointerdown',e=>{
 if(!ready||busy||mode==='pan'||selectionPan||gesture||e.button!==0)return;e.preventDefault();const p=point(e);
 if(mode==='text'){
  if(document.activeElement===$('new-text'))$('new-text').blur();
  lastPointer=e.pointerType;
  const handle=currentHandle(p,e.pointerType==='touch');
  if(handle){gesture={id:e.pointerId,start:p,current:p,slot:selectedText,before:ops()[selectedText],corner:handle.corner};marks.setPointerCapture(e.pointerId);redraw();return}
  const r=marks.getBoundingClientRect(),pad=e.pointerType==='touch'?12:5;
  const slot=hitText(ops(),p,measureText,pad*view.width/r.width,pad*view.height/r.height);
  if(slot>=0){selectText(slot);gesture={id:e.pointerId,start:p,current:p,slot,before:ops()[slot]};}
  else {const wasSelected=selectedText>=0;if(wasSelected)selectText(-1,true);gesture={id:e.pointerId,start:p,current:p,dismiss:wasSelected}}
  redraw();marks.setPointerCapture(e.pointerId);return
 }
 if(isRegionMode(mode)&&floating&&(p.x<floating.dx||p.x>floating.dx+floating.w||p.y<floating.dy||p.y>floating.dy+floating.h))Object.assign(floating,clampMove(floating,p.x-floating.w/2,p.y-floating.h/2,view.width,view.height));
 gesture={id:e.pointerId,start:p,current:p,...(isRegionMode(mode)&&floating?{dx:floating.dx,dy:floating.dy}:{})};if(isRegionMode(mode)&&!floating)selection=null;if(isRegionMode(mode))redraw();marks.setPointerCapture(e.pointerId)
});
function dragText(g,p){
 const r=marks.getBoundingClientRect();
 if(!g.textPreview&&Math.hypot((p.x-g.start.x)*r.width/view.width,(p.y-g.start.y)*r.height/view.height)<4)return;
 g.textPreview=g.corner?resizeText(g.before,g.corner,p.x-g.start.x,p.y-g.start.y,view.width,view.height,measureText):placeText(g.before,g.before.x+p.x-g.start.x,g.before.y+p.y-g.start.y,view.width,view.height,measureText);
 if(g.corner)$('text-size').value=String(g.textPreview.size);
}
marks.addEventListener('pointermove',e=>{
 if(gesture?.id!==e.pointerId){
  if(ready&&!busy&&mode==='text'&&e.pointerType==='mouse'){const p=point(e),h=currentHandle(p,false);marks.style.cursor=h?(h.corner==='nw'||h.corner==='se'?'nwse-resize':'nesw-resize'):hitText(ops(),p,measureText)>=0?'move':'crosshair'}
  return
 }gesture.current=point(e);
 if(mode==='text'&&gesture.slot!==undefined){dragText(gesture,gesture.current);redraw();return}
 if(mode==='erase'||isRegionMode(mode)){if(isRegionMode(mode)&&floating&&gesture.dx!==undefined)Object.assign(floating,clampMove(floating,gesture.dx+gesture.current.x-gesture.start.x,gesture.dy+gesture.current.y-gesture.start.y,view.width,view.height));redraw()}
});
marks.addEventListener('pointerup',e=>{
 if(gesture?.id!==e.pointerId)return;const p=point(e),g=gesture;gesture=null;marks.releasePointerCapture(e.pointerId);
 if(mode==='text'){
  if(g.slot!==undefined){dragText(g,p);const o=g.textPreview;if(o&&(o.x!==g.before.x||o.y!==g.before.y||o.size!==g.before.size)){recordEdit({slot:g.slot,before:g.before,o});selectText(g.slot)}redraw();return}
  if(g.dismiss)return;
  const r=marks.getBoundingClientRect();if(Math.hypot((p.x-g.start.x)*r.width/view.width,(p.y-g.start.y)*r.height/view.height)>=12)return;
  const t=$('new-text').value.trim();if(t){const o=placeText({type:'text',x:p.x,y:p.y,text:t,color:$('text-color').value,size:inputSize()},p.x,p.y,view.width,view.height,measureText);if(addOp(o)){selectText(ops().length-1);redraw()}}else note('Сначала введите текст.',true);return
 }
 if(isRegionMode(mode)){if(floating){if(g.dx!==undefined)Object.assign(floating,clampMove(floating,g.dx+p.x-g.start.x,g.dy+p.y-g.start.y,view.width,view.height))}else if(Math.hypot(p.x-g.start.x,p.y-g.start.y)>=3){selection=pixelRect(g.start,p,view.width,view.height);if(mode==='patch')startMove(false,true)}redraw();return}
 if(mode==='erase'){const r=rectangle(g.start,p);if(r.w>=.5&&r.h>=.5)addOp({type:'erase',...r,color:$('erase-color').value});else redraw()}
});
function cancelGesture(){const g=gesture;gesture=null;if(g?.slot!==undefined&&ops()[g.slot]?.type==='text')selectText(g.slot);if(g&&marks.hasPointerCapture(g.id))marks.releasePointerCapture(g.id);redraw()}
marks.addEventListener('pointercancel',cancelGesture);
marks.addEventListener('lostpointercapture',()=>{if(gesture)cancelGesture()});
marks.addEventListener('pointerleave',()=>{if(!gesture)marks.style.cursor=''});
const viewport=$('viewport');let mousePan=null;
viewport.addEventListener('pointerdown',e=>{if(!ready||busy||e.pointerType!=='mouse'||e.button!==0||!(mode==='pan'||selectionPan))return;e.preventDefault();mousePan={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};viewport.setPointerCapture(e.pointerId);viewport.classList.add('mouse-panning')});
viewport.addEventListener('pointermove',e=>{if(mousePan?.id!==e.pointerId)return;viewport.scrollTo(mousePan.left+mousePan.x-e.clientX,mousePan.top+mousePan.y-e.clientY)});
function endPan(e){if(mousePan?.id!==e.pointerId)return;mousePan=null;viewport.classList.remove('mouse-panning');if(viewport.hasPointerCapture(e.pointerId))viewport.releasePointerCapture(e.pointerId)}
for(const event of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(event,endPan);
document.addEventListener('keydown',e=>{if(!ready||busy||e.target.matches('input,textarea,select,[contenteditable=true]'))return;
 if(e.key==='Escape'){if(gesture)cancelGesture();else if(selectedText>=0){selectText(-1,true);redraw()}return}
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();const redo=e.key.toLowerCase()==='y'||e.shiftKey;$(redo?'redo':'undo').click()}
});
function changePage(i){if(!ready||busy||!doc||i<0||i>=doc.numPages)return;selectText(-1,true);index=i;$('viewport').scrollTo(0,0);renderPage().catch(()=>{})}
function changeZoom(z){if(!ready||busy)return;zoom=Math.max(1,Math.min(4,z));renderPage().catch(()=>{})}
$('prev').onclick=()=>changePage(index-1);$('next').onclick=()=>changePage(index+1);$('page').onchange=()=>changePage(Number($('page').value));$('zoom-in').onclick=()=>changeZoom(zoom+.5);$('zoom-out').onclick=()=>changeZoom(zoom-.5);$('zoom-fit').onclick=()=>changeZoom(1);
for(const t of ['pan','text','erase','select','patch'])$('tool-'+t).onclick=()=>setMode(t);
function startMove(cut,patch=false){if(!photo||!selection||floating)return;if(ops().filter(o=>o.type==='move').length>=MAX_MOVES){note('До '+MAX_MOVES+' перемещений на фото за один сеанс.',true);return}if(photo.width*photo.height>(policy.mobile?4000000:8000000)||selection.w*selection.h>(policy.mobile?2000000:4000000)){note('Область слишком велика для безопасного перемещения.',true);return}floating={type:'move',...selection,dx:selection.x,dy:selection.y,cut,color:$('move-color').value,...(patch?{patch:true,feather:Number($('patch-feather').value),matchTone:$('patch-tone').checked}:{})};redraw();updateControls()}
$('copy-region').onclick=()=>startMove(false);$('cut-region').onclick=()=>startMove(true);$('move-color').oninput=()=>{if(floating){floating.color=$('move-color').value;redraw()}};
$('patch-feather').oninput=()=>{$('patch-feather-value').textContent=$('patch-feather').value+' px';if(floating?.patch){floating.feather=Number($('patch-feather').value);redraw()}};$('patch-tone').onchange=()=>{if(floating?.patch){floating.matchTone=$('patch-tone').checked;redraw()}};
$('apply-region').onclick=()=>{if(!floating)return;const o={...floating};selection=floating=null;if(o.dx===o.x&&o.dy===o.y){redraw();updateControls();return}addOp(o)};
$('scroll-region').onclick=()=>{selectionPan=!selectionPan;gesture=null;marks.classList.toggle('editing',!selectionPan&&ready&&!busy);redraw()};$('cancel-region').onclick=()=>{selection=floating=null;redraw();updateControls()};
$('white').onclick=()=>{$('erase-color').value='#ffffff'};$('black').onclick=()=>{$('erase-color').value='#000000'};
$('undo').onclick=()=>{if(!undos.length||busy)return;selection=floating=null;const a=undos.pop();selectText(-1,true);applyTextHistory(operations.get(a.index),a,true);redos.push(a);cleanResult();if(index!==a.index)changePage(a.index);redraw();updateControls();note('Правок: '+undos.length)};
$('redo').onclick=()=>{if(!redos.length||busy)return;selection=floating=null;const a=redos.pop(),list=operations.get(a.index)||[];selectText(-1,true);applyTextHistory(list,a);operations.set(a.index,list);undos.push(a);cleanResult();if(index!==a.index)changePage(a.index);redraw();updateControls();note('Правок: '+undos.length)};
let cancelled=false,exportJob=null;
function presentResult(blob,name,detail){result=blob;url=URL.createObjectURL(result);$('download').href=url;$('download').download=name;$('download').textContent='Скачать '+(blob.type==='image/png'?'PNG':'PDF');$('result-detail').textContent=detail;$('result').hidden=false;try{$('share').hidden=!navigator.canShare?.({files:[new File([result],name,{type:blob.type})]})}catch{$('share').hidden=true}note((blob.type==='image/png'?'PNG':'PDF')+' готов. Исходный файл не изменён.');$('result').scrollIntoView({block:'nearest'})}
async function paintExportOverlay(list){const c=document.createElement('canvas');c.width=photo.width;c.height=photo.height;try{paintOperations(c.getContext('2d',{alpha:true,colorSpace:'srgb'}),list,1,1);const png=await new Promise(r=>c.toBlob(r,'image/png'));if(!png)throw Error('Не удалось сформировать слой');return await png.arrayBuffer()}finally{clearCanvas(c)}}
async function savePhoto(check){const target=$('photo-format').value,list=ops();let src=photo.bytes,r=null,group=[],steps=0;const moves=list.filter(o=>o.type==='move').length;const flush=async out=>{check();const overlay=await paintExportOverlay(group);check();r=await photoRequest({action:'save',target:out,input:src.buffer,overlay},[overlay]);src=r.bytes;group=[];check()};
 note('Сохраняем в исходном разрешении и цветовом профиле…');$('export-progress').value=.1;
 for(const o of list){if(o.type!=='move'){group.push(o);continue}if(group.length)await flush('PNG');check();note((o.patch?'Накладываем заплатку ':'Переносим слой ')+(++steps)+' / '+moves+'…');$('export-progress').value=.1+.7*steps/(moves||1);r=await photoRequest({action:'move',input:src.buffer,operation:o});src=r.bytes;check()}
 if(group.length||!r||target==='PDF')await flush(target);check();const blob=new Blob([r.bytes],{type:r.mime}),name=file.name.replace(/\.[^.]+$/,'')+(photo.sdrCopy?'-sdr-edited':'-edited')+'.'+target.toLowerCase();presentResult(blob,name,photo.width+' × '+photo.height+' · '+(blob.size/MiB).toFixed(2)+' МиБ'+(photo.sdrCopy?' · SDR 8 бит · sRGB':r.metadata.iccPresent?' · ICC сохранён':'')+(photo.depth16?' · 16 бит':'')+(r.metadata.pdfHDRArchive?' · HDR PNG во вложении (отображение зависит от просмотрщика)':photo.hdr?' · HDR сохранён':'')+(r.metadata.sourceDpi?' · DPI сохранён':target==='PDF'?' · исходный DPI отсутствовал, 96 DPI':''))
}


async function save(){if(!ready||busy||!undos.length||floating)return;busy=true;cancelled=false;cleanResult();setMode('pan');updateControls();$('export-progress').hidden=false;$('export-progress').value=0;$('cancel').hidden=false;const dpi=Number($('dpi').value),token=epoch;const check=()=>{checkOpen(token);if(cancelled)throw new DOMException('Сохранение отменено','AbortError')};try{
 if(photo){await savePhoto(check);return}
 const erased=new Map();for(const [i,l] of operations)if(l.length)erased.set(i,l.slice());
 const r=await exportEditedPDF(bytes,source,erased,{dpi,mobile:policy.mobile,fontkit:globalThis.fontkit,fontBytes:await font(),check,viewportFor:async i=>{const p=await doc.getPage(i+1);return p.getViewport({scale:1})},onProgress:(i,n)=>{$('export-progress').value=(i-1)/n;note('Сохраняем страницу '+i+' / '+n)},renderErased:async(i,list,dims,dpi)=>{
  const p=await doc.getPage(i+1),v=p.getViewport({scale:dpi/72}),base=p.getViewport({scale:1}),c=document.createElement('canvas');c.width=dims.w;c.height=dims.h;try{check();const ctx=c.getContext('2d',{alpha:false,colorSpace:'srgb'});exportJob=p.render({canvasContext:ctx,viewport:v,background:'#fff'});await exportJob.promise;exportJob=null;check();paintOperations(ctx,list,v.width/base.width,v.height/base.height);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('Не удалось создать страницу');return new Uint8Array(await blob.arrayBuffer())}finally{clearCanvas(c);p.cleanup()}
 }});check();result=new Blob([r.bytes],{type:'application/pdf'});url=URL.createObjectURL(result);const name=file.name.replace(/\.pdf$/i,'')+'-edited.pdf';$('download').href=url;$('download').download=name;$('result-detail').textContent=doc.numPages+' стр. · '+(result.size/MiB).toFixed(2)+' МиБ'+(r.rasterPages?' · '+r.rasterPages+' стр. с удалением при '+dpi+' DPI':' · текст векторный, страницы не растеризованы');$('result').hidden=false;try{$('share').hidden=!navigator.canShare?.({files:[new File([result],name,{type:'application/pdf'})]})}catch{$('share').hidden=true}note('PDF готов. Исходный файл не изменён.');$('result').scrollIntoView({block:'nearest'});
 }catch(e){if(token===epoch)note(cancelled?'Сохранение отменено':e.message||'Не удалось сохранить PDF',!cancelled)}finally{if(token===epoch){busy=false;exportJob=null;$('export-progress').hidden=true;$('cancel').hidden=true;updateControls()}}}
$('save').onclick=save;$('cancel').onclick=()=>{cancelled=true;exportJob?.cancel();stopPhotoWorker()};$('share').onclick=async()=>{if(result)try{await navigator.share({files:[new File([result],$('download').download,{type:result.type})]})}catch(e){if(e.name!=='AbortError')note('Используйте кнопку «Скачать».',true)}};
$('edit-open').onclick=()=>{if(!opening&&!busy)$('pdf-file').click()};$('pick').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('pdf-file').click()}};$('pick').ondragover=e=>{e.preventDefault();$('pick').classList.add('over')};$('pick').ondragleave=()=>$('pick').classList.remove('over');$('pick').ondrop=e=>{e.preventDefault();$('pick').classList.remove('over');if(e.dataTransfer.files.length===1)open(e.dataTransfer.files[0]);else note('Выберите один PDF.',true)};$('pdf-file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)open(f)};$('photo-file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)open(f)};$('pick-photo').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('photo-file').click()}};$('copy-hdr-diagnostic').onclick=async()=>{const field=$('hdr-diagnostic');try{await navigator.clipboard.writeText(field.value);$('copy-hdr-diagnostic').textContent='Скопировано'}catch{field.focus();field.select();note('Выделите и скопируйте диагностику.')}};$('open-sdr').onclick=()=>{const f=pendingHDR;if(f)open(f,true)};$('dismiss-sdr').onclick=()=>{pendingHDR=null;$('hdr-choice').hidden=true;note('Исходный файл не изменён.')};$('photo-format').onchange=()=>{cleanResult();$('save').textContent='Сохранить '+$('photo-format').value};$('close').onclick=async()=>{await reset();note('Документ закрыт. Файлы не покидают устройство.')};window.addEventListener('pagehide',()=>{cancelled=true;exportJob?.cancel();reset()});

let resizeTimer,previousWidth=0;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!ready||busy)return;const w=$('viewport').clientWidth;if(w===previousWidth)return;previousWidth=w;renderPage().catch(()=>{})},160)});
