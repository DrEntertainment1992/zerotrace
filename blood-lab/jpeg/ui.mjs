const $=id=>document.getElementById(id);
let file=null,worker=null,timer;
const setStatus=(s,error=false)=>{$('status').textContent=s;$('status').classList.toggle('error',error)};
const ms=n=>n.toFixed(2)+' мс';
const summary=d=>d.exact.toFixed(2)+'% точных; max Δ '+d.max+'; среднее Δ '+d.mean.toFixed(3);
function finish(){clearTimeout(timer);worker?.terminate();worker=null;$('run').disabled=false;$('cancel').disabled=true;$('choose').disabled=false;$('clear').disabled=false;}
function source(){$('source').textContent=file?file.name+' · '+(file.size/1048576).toFixed(2)+' МиБ':'Тестовый JPEG · 1600 × 1200';$('results').hidden=true;}
$('choose').onclick=()=>$('file').click();
$('file').onchange=()=>{file=$('file').files[0]||null;source();};
$('clear').onclick=()=>{file=null;$('file').value='';source();};
$('cancel').onclick=()=>{finish();setStatus('Тест отменён.');};
$('run').onclick=()=>{
 if(worker)return;
 $('results').hidden=true;$('run').disabled=true;$('cancel').disabled=false;$('choose').disabled=true;$('clear').disabled=true;
 setStatus('Запускаем JPEG-тест…');
 try{
  worker=new Worker(new URL('./worker.mjs?v=0173',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{
   if(data.status){setStatus(data.status);return;}
   if(data.error){finish();setStatus(data.error,true);return;}
   const r=data.result;if(!r)return;finish();
   $('dimensions').textContent=r.width+' × '+r.height+' · '+(r.size/1048576).toFixed(2)+' МиБ';
   for(const k of ['blood','copy','bloodTotal','bloodInit','magick','magickInit'])$(k).textContent=ms(r[k]);
   $('comparison').textContent=summary(r.comparison);
   $('browser').textContent=r.browser==null?'—':ms(r.browser);
   $('browserDiff').textContent=r.browserDiff?summary(r.browserDiff):r.browserReason;
   $('results').hidden=false;setStatus('Готово: '+(r.comparison.exact===100&&!r.comparison.alpha?'пиксели Blood и ImageMagick совпали.':'пиксели декодеров различаются.'));
  };
  worker.onerror=()=>{finish();setStatus('JPEG-тест не запустился в этом браузере.',true);};
  timer=setTimeout(()=>{finish();setStatus('Тест остановлен: 90 секунд. Попробуйте меньший JPEG.',true);},90000);
  worker.postMessage({file});
 }catch(err){finish();setStatus(err.message,true);}
};
window.addEventListener('pagehide',finish);
