import {validateBatch} from './batch.mjs?v=0175';
const $=id=>document.getElementById(id);
let files=[],worker=null,timer,idle,busy=false,urls=[];
const setStatus=(s,error=false)=>{$('status').textContent=s;$('status').classList.toggle('error',error)};
const ms=n=>n.toFixed(2)+' мс';
const initMs=n=>n===0?'Уже загружен':ms(n);
const summary=d=>d.exact.toFixed(2)+'% точных; max Δ '+d.max+'; среднее Δ '+d.mean.toFixed(3)+(d.alpha?'; α различий '+d.alpha:'');
function hidePNG(){urls.forEach(url=>URL.revokeObjectURL(url));urls=[];$('pngResults').hidden=true;$('pngDownloads').hidden=true;}
function destroy(){clearTimeout(idle);worker?.terminate();worker=null;}
function finish(keep=false){clearTimeout(timer);busy=false;if(keep){clearTimeout(idle);idle=setTimeout(destroy,60000);}else destroy();$('run').disabled=false;$('repeat').disabled=false;$('pngRun').disabled=false;$('cancel').disabled=true;$('choose').disabled=false;$('clear').disabled=false;}
function source(){$('source').textContent=files.length===1?files[0].name+' · '+(files[0].size/1048576).toFixed(2)+' МиБ':files.length?files.length+' JPEG · '+(files.reduce((n,f)=>n+f.size,0)/1048576).toFixed(2)+' МиБ':'Тестовый JPEG · 1600 × 1200';$('results').hidden=true;$('batchResults').hidden=true;hidePNG();}
$('choose').onclick=()=>$('file').click();
$('file').onchange=()=>{
 const selection=Array.from($('file').files);
 if(!selection.length)return;
 try{validateBatch(selection);files=selection;source();setStatus('Выбрано '+files.length+' JPEG.');}catch(err){$('file').value='';setStatus(err.message,true);}
};
$('clear').onclick=()=>{files=[];$('file').value='';source();finish();setStatus('Сброшено. Следующий тест начнётся с загрузки модулей.');};
$('cancel').onclick=()=>{finish();setStatus('Тест отменён.');};
function showBatch(r){
 $('batchCount').textContent=r.rows.length+' JPEG · '+r.pixelCount.toLocaleString('ru-RU')+' пикселей';
 for(const [id,value] of Object.entries({batchBlood:ms(r.bloodTotal),batchMagick:ms(r.magick),batchBloodInit:initMs(r.bloodInit),batchMagickInit:initMs(r.magickInit),batchBloodFull:ms(r.bloodTotal+r.bloodInit),batchMagickFull:ms(r.magick+r.magickInit),batchMatch:summary(r.comparison)}))$(id).textContent=value;
 $('batchRows').replaceChildren();
 for(const row of r.rows){
  const block=document.createElement('article'),title=document.createElement('h3'),detail=document.createElement('p'),comparison=document.createElement('p');
  title.textContent=row.name; detail.textContent=row.width+' × '+row.height+' · Blood '+ms(row.blood)+' · ImageMagick '+ms(row.magick);
  comparison.textContent=summary(row.comparison)+(row.tagged?' · есть APP1/APP2/APP14':'');
  block.append(title,detail,comparison);$('batchRows').append(block);
 }
 $('batchResults').hidden=false;setStatus('Готово: '+(r.comparison.exact===100&&!r.comparison.alpha?'все пиксели пакета совпали.':'есть различия пикселей, см. результаты каждого файла.'));
}
function showSingle(r){
 $('dimensions').textContent=r.width+' × '+r.height+' · '+(r.size/1048576).toFixed(2)+' МиБ';
 for(const k of ['blood','copy','bloodTotal','magick'])$(k).textContent=ms(r[k]);
 for(const k of ['bloodInit','magickInit'])$(k).textContent=initMs(r[k]);
 $('comparison').textContent=summary(r.comparison);
 $('browser').textContent=r.browser==null?'—':ms(r.browser);
 $('browserDiff').textContent=r.browserDiff?summary(r.browserDiff):r.browserReason;
 $('results').hidden=false;setStatus('Готово: '+(r.comparison.exact===100&&!r.comparison.alpha?'пиксели Blood и ImageMagick совпали.':'пиксели декодеров различаются.'));
}
const dp=d=>d?d.x.toFixed(2)+' × '+d.y.toFixed(2)+' DPI':'Не указан';
function showPNG(r){
 $('pngDimensions').textContent=r.width+' × '+r.height+' · EXIF '+r.orientation;
 $('pngBlood').textContent=ms(r.blood);$('pngMagick').textContent=ms(r.magick);
 $('pngBloodInit').textContent=initMs(r.bloodInit);$('pngMagickInit').textContent=initMs(r.magickInit);
 $('pngSizes').textContent=(r.bloodBytes.length/1048576).toFixed(2)+' / '+(r.magickBytes.length/1048576).toFixed(2)+' МиБ';
 $('pngICC').textContent=r.icc?(r.profileBytes?'Совпал · '+r.profileBytes+' байт':'В обоих отсутствует'):'Не совпал';
 $('pngDpi').textContent=(r.dpi?'Совпал · ':'Не совпал · ')+dp(r.sourceDpi);
 $('pngDpiOutput').textContent=dp(r.bloodDpi)+' / '+dp(r.magickDpi);
 $('pngDiff').textContent=summary(r.comparison);
 const ok=r.icc&&r.dpi&&r.dimensions&&r.comparison.exact===100&&!r.comparison.alpha;
 if(ok){
  for(const [id,b] of [['pngDownloadB',r.bloodBytes],['pngDownloadM',r.magickBytes]]){
   const url=URL.createObjectURL(new Blob([b],{type:'image/png'}));urls.push(url);$(id).href=url;
  }
  $('pngDownloads').hidden=false;
 }
 $('pngResults').hidden=false;setStatus(ok?'Готово: оба PNG прошли проверку.':'Готово: есть различия, экспериментальный PNG не предлагается для скачивания.',!ok);
}
function run(repeat=false,png=false){
 if(busy)return;
 try{
  const selected=repeat?[]:files;
  validateBatch(selected,repeat);if(png&&selected.length>1){setStatus('Для теста PNG выберите один JPEG.',true);return;}
  clearTimeout(idle);busy=true;
  $('results').hidden=true;$('batchResults').hidden=true;hidePNG();$('run').disabled=true;$('pngRun').disabled=true;$('repeat').disabled=true;$('cancel').disabled=false;$('choose').disabled=true;$('clear').disabled=true;
  setStatus('Запускаем JPEG-тест…');
  if(!worker){
   worker=new Worker(new URL('./worker.mjs?v=0176',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(data.status){setStatus(data.status);return;}
    if(data.error){finish();setStatus(data.error,true);return;}
    if(data.png){finish(true);showPNG(data.png);}
    else if(data.batch){finish(true);showBatch(data.batch);}
    else if(data.result){finish(true);showSingle(data.result);}
   };
   worker.onerror=()=>{finish();setStatus('JPEG-тест не запустился в этом браузере.',true);};
  }
  timer=setTimeout(()=>{finish();setStatus('Тест остановлен: 90 секунд. Попробуйте меньший пакет.',true);},90000);
  worker.postMessage({files:selected,repeat,png});
 }catch(err){finish();setStatus(err.message,true);}
}
$('run').onclick=()=>run();
$('repeat').onclick=()=>run(true);
$('pngRun').onclick=()=>run(false,true);
window.addEventListener('pagehide',()=>{hidePNG();finish()});
