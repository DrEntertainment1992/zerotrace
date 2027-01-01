const $=id=>document.getElementById(id);
let worker=null,timer=null,file=null;
const nav=document.querySelector('.tool-tabs');
nav.scrollLeft=nav.scrollWidth;
const status=(text,error=false)=>{$('status').textContent=text;$('status').classList.toggle('error',error);};
function finish(){
  clearTimeout(timer);
  worker?.terminate();worker=null;
  $('run').disabled=false;$('cancel').disabled=true;$('file').disabled=false;$('choose').disabled=false;$('size').disabled=!!file;$('clear').disabled=false;
}
const fmt=x=>x.toFixed(2)+' мс';
$('choose').onclick=()=>$('file').click();
$('file').addEventListener('change',()=>{
  file=$('file').files[0]||null;
  $('source').textContent=file?file.name+' · '+(file.size/1048576).toFixed(2)+' МиБ':'Синтетические данные';
  $('size').disabled=!!file;
});
$('clear').onclick=()=>{
  file=null;$('file').value='';$('source').textContent='Синтетические данные';$('size').disabled=false;
};
$('run').onclick=()=>{
  if(worker)return;
  $('results').hidden=true;$('run').disabled=true;$('cancel').disabled=false;$('file').disabled=true;$('choose').disabled=true;$('size').disabled=true;$('clear').disabled=true;
  status('Запуск теста…');
  try{
    worker=new Worker(new URL('./worker.mjs?v=0172',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(data.status){status(data.status);return;}
      if(data.error){finish();status(data.error,true);return;}
      const r=data.result;if(!r)return;
      finish();$('size').disabled=!!file;
      $('crc').textContent=r.crc;
      $('result-size').textContent=(r.size/1048576).toFixed(2)+' МиБ';
      $('blood').textContent=fmt(r.blood);$('indexed').textContent=fmt(r.indexed);$('zip').textContent=fmt(r.zip);
      $('blood8').textContent=fmt(r.blood8);$('js8').textContent=fmt(r.js8);$('copy').textContent=fmt(r.copy);$('init').textContent=fmt(r.init);
      $('results').hidden=false;status('Готово: все контрольные суммы совпали.');
    };
    worker.onerror=()=>{finish();status('Не удалось запустить тест Blood в этом браузере.',true);};
    timer=setTimeout(()=>{finish();status('Тест остановлен: превышено время 30 секунд.',true);},30000);
    worker.postMessage({file,length:Number($('size').value)*1048576});
  }catch(err){finish();status(err.message,true);}
};
$('cancel').onclick=()=>{finish();$('size').disabled=!!file;status('Тест отменён.');};
window.addEventListener('pagehide',finish);
