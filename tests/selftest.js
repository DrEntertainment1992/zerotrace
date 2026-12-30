import {convertFile,inspectFile,sanitizeSvg,makeArchive} from '../core.js?v=006';
import {detectBytes} from '../formats.js?v=006';
const $=id=>document.getElementById(id);
function assert(v,msg){if(!v)throw Error(msg)}
async function file(name){const resp=await fetch('fixtures/'+name);assert(resp.ok,'Fixture not found');return new File([await resp.blob()],name)}
async function convert(n,target,options={}){const f=await file(n),type=await inspectFile(f),results=[];await convertFile(f,type,target,options,r=>results.push(r));for(const r of results){assert(r.blob.size>0,'Пустой результат');assert(detectBytes(new Uint8Array(await r.blob.slice(0,16384).arrayBuffer()))===target,'Неверный формат')}return results}
$('run').onclick=async()=>{let ok=0,bad=0;const out=$('output');out.replaceChildren();$('run').disabled=true;const start=performance.now();
 async function test(name,fn){$('status').textContent='Проверка: '+name;let t=performance.now(),p=document.createElement('p');try{let detail=await fn();ok++;p.textContent='PASS · '+name+(detail?' · '+detail:'')+ ' · '+Math.round(performance.now()-t)+' мс'}catch(e){bad++;p.textContent='FAIL · '+name+' · '+e.message;p.className='error'}out.append(p)}
 for(const n of ['tagged.png','wide.png','tagged.jpg','tagged.tiff'])for(const to of ['PNG','JPEG','TIFF','PDF'])await test(n+' → '+to,async()=>{const [r]=await convert(n,to),m=r.metadata;assert(m.iccPreserved,'ICC изменился');assert(JSON.stringify(m.sourceDpi)===JSON.stringify(m.outputDpi),'DPI изменился');return m.outputDpi.x+'×'+m.outputDpi.y+' DPI · ICC '+m.profileBytes+' байт'});
 for(const to of ['WebP','AVIF','ICO'])await test('Несовместимый DPI → '+to,async()=>{let denied=false;try{await convert('tagged.png',to)}catch(e){denied=/DPI|ICC/.test(e.message)}assert(denied,'Не заблокировано');return 'пропуск метаданных запрещён'});
 for(const to of ['WebP','AVIF','ICO'])await test('Без DPI/ICC → '+to,async()=>{await convert('untagged.png',to)});
 for(const n of ['sample.heic','sample.avif','sample.bmp','sample.gif','sample.ico','sample.svg'])await test(n+' → PNG',async()=>{await convert(n,'PNG')});
 await test('PDF 2 страницы: 300 DPI',async()=>{const r=await convert('pages.pdf','JPEG',{dpi:300});assert(r.length===2,'Количество страниц');for(const x of r){assert(x.width===600&&x.height===300,'Плотность растра');assert(x.metadata.outputDpi.x===300,'Не 300 DPI')}return '2 × 600×300'});
 await test('PDF с CJK CMap',async()=>{const r=await convert('cjk.pdf','PNG',{dpi:150});assert(r.length===1,'Страница PDF');assert(performance.getEntriesByType('resource').some(e=>e.name.endsWith('resources.bin')),'Нет загрузки локального пакета CMap/шрифтов')});
 await test('Нестандартная гамма без ICC',async()=>{let denied=false;try{await convert('nonstandard-gamma.png','JPEG')}catch(e){denied=/нестандартный цвет/.test(e.message)}assert(denied,'Цвет нельзя преобразовывать молча')});
 for(const to of ['JPEG','PNG','TIFF'])await test('PDF с исходным sRGB ICC → '+to,async()=>{const r=await convert('pdf-tagged.pdf',to,{dpi:300});assert(r.length===1,'Страница PDF');const m=r[0].metadata;assert(m.pdfSourceMatched&&m.iccPreserved&&m.profileBytes===588&&m.outputDpi.x===300,'ICC или DPI изменился');return 'ICC 588 байт, 300 DPI'});
 await test('PDF с широким охватом: отказ по умолчанию',async()=>{let denied=false;try{await convert('pdf-wide.pdf','JPEG',{dpi:150})}catch(e){denied=/цветовых пространств/.test(e.message)}assert(denied,'Широкий охват не заблокирован')});
 await test('PDF с широким охватом: явный sRGB',async()=>{const [r]=await convert('pdf-wide.pdf','PNG',{dpi:150,allowPdfColorConvert:true});assert(r.metadata.pdfColorMode==='converted'&&r.metadata.iccPreserved&&!r.metadata.pdfSourceMatched,'Неверная политика ICC')});
 await test('PDF без ICC, оттенки серого',async()=>{const [r]=await convert('pdf-gray.pdf','PNG',{dpi:150});assert(r.metadata.pdfColorMode==='assigned'&&r.metadata.profileBytes>0&&r.metadata.iccPreserved,'Нет встроенного sRGB')});
 await test('SVG внешние ссылки',()=>{let x=sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><image href="https://example.test/a.png"/><script>alert(1)</script><rect width="100" height="100" onload="alert(1)"/></svg>');assert(!/example\.test|script|onload/.test(x.text),'Небезопасный элемент')});
 await test('Большое фото 12 Мп',async()=>{const [r]=await convert('large.jpg','PNG',{resize:2048});assert(r.width===2048&&r.height===1536,'Размер');assert(r.metadata.iccPreserved&&r.metadata.outputDpi.x===300,'Метаданные');return '2048×1536 · 300 DPI'});
 await test('16 бит: отказ без потери точности',async()=>{let denied=false;try{await convert('16bit.png','JPEG')}catch(e){denied=/16-битный/.test(e.message)}assert(denied,'16-битный файл преобразован')});
 const data=async(f,target,options={})=>{const out=[];await convertFile(f,await inspectFile(f),target,options,r=>out.push(r));return out};
 const txt=(content,name)=>new File([content],name);
 const csv=txt('имя;код;описание\r\n"Анна";00123;"строка 1\nстрока 2; ""цитата"""\r\n','test.csv');
 const expected=[['имя','код','описание'],['Анна','00123','строка 1\nстрока 2; "цитата"']];
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 await test('CSV → JSON: кириллица, кавычки и нули',async()=>{const [r]=await data(csv,'JSON');assert(same(JSON.parse(await r.blob.text()),expected),'Данные изменились')});
 await test('CSV → XLSX → JSON',async()=>{const [r]=await data(csv,'XLSX');const [j]=await data(new File([r.blob],r.name),'JSON');assert(same(JSON.parse(await j.blob.text()),expected),'Данные изменились')});
 await test('CSV → TSV → JSON',async()=>{const [r]=await data(csv,'TSV');const [j]=await data(new File([r.blob],r.name),'JSON');assert(same(JSON.parse(await j.blob.text()),expected),'Данные изменились')});
 await test('JSON → XLSX, сохранение типов',async()=>{const [r]=await data(txt('[[true,42,"007"]]','test.json'),'XLSX');const [j]=await data(new File([r.blob],r.name),'JSON');assert(same(JSON.parse(await j.blob.text()),[[true,42,'007']]),'Типы изменились')});
 await test('Защита CSV от формул',async()=>{let blocked=false;try{await data(txt('[["=WEBSERVICE(1)"]]','test.json'),'CSV')}catch(e){blocked=/формула/.test(e.message)}assert(blocked,'Опасная формула не заблокирована')});
 await test('ZIP: два файла без изменения байтов',async()=>{const blob=new File([Uint8Array.of(0,255,1,7,128)],'тест.bin');const [z]=await makeArchive([csv,blob]);const r=await data(new File([z.blob],z.name),'Извлечь');assert(r.length===2&&r[1].name===blob.name&&same(Array.from(new Uint8Array(await r[1].blob.arrayBuffer())),[0,255,1,7,128]),'Бинарный файл изменился');assert(await r[0].blob.text()===await csv.text(),'CSV изменился')});
 await test('ZIP: отказ при повреждении',async()=>{const [z]=await makeArchive([csv]);const b=new Uint8Array(await z.blob.arrayBuffer());b[b.length-22]=0;let blocked=false;try{await data(new File([b],'broken.zip'),'Извлечь')}catch(e){blocked=/ZIP/.test(e.message)}assert(blocked,'Повреждённый архив не отклонён')});
 await test('ZIP: лимит результата',async()=>{const [z]=await makeArchive([csv]);let blocked=false;try{await data(new File([z.blob],z.name),'Извлечь',{remaining:1})}catch(e){blocked=/объём|предел/.test(e.message)}assert(blocked,'Лимит не сработал')});
 const external=performance.getEntriesByType('resource').filter(e=>{try{return new URL(e.name).protocol.match(/^https?:$/)&&new URL(e.name).origin!==location.origin}catch{return false}});
 await test('Запросы из основной страницы',()=>assert(external.length===0,'Внешние ресурсы: '+external.length));
 $('status').textContent='Завершено: '+ok+' успешно, '+bad+' ошибок · '+Math.round((performance.now()-start)/1000)+' с';$('run').disabled=false;
};
