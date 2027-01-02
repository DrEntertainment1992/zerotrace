import {verifyCSVWritten} from './blood-lab/csv/core.mjs?v=0224';
import {verifyXLSX} from './blood-lab/xlsx/core.mjs?v=0224';
import {unpackZip,packZip} from './zip-core.js?v=0224';
const MiB=1024**2, MAX_CELLS=250000, MAX_ROWS=50000, MAX_COLS=512, MAX_TEXT=8*MiB;
const decode=b=>{if(b.length>MAX_TEXT)throw Error('Текстовая таблица больше 8 МБ');try{return new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{throw Error('Поддерживается UTF-8 / UTF-8 BOM')}};
const encode=s=>new TextEncoder().encode(s);
function shape(rows){if(rows.length>MAX_ROWS)throw Error('Лимит 50 000 строк');let cols=0;for(const r of rows){cols=Math.max(cols,r.length);if(r.length>MAX_COLS||cols*rows.length>MAX_CELLS)throw Error('Лимит 250 000 ячеек и 512 столбцов')}return {rows:rows.length,cols}}
function scalar(v){if(v===null||typeof v==='string'||typeof v==='boolean')return v;if(typeof v==='number'&&Number.isFinite(v)&&(!Number.isInteger(v)||Number.isSafeInteger(v)))return v;throw Error('В таблицах допускаются только строки, числа безопасной точности, логические значения и null')}
function delimiter(s){let q=false,counts={',':0,';':0,'\t':0};for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'){if(q&&s[i+1]==='"')i++;else q=!q}else if(!q){if(c==='\n'||c==='\r')break;if(c in counts)counts[c]++}}const entries=Object.entries(counts).sort((a,b)=>b[1]-a[1]);if(entries[0][1]&&entries[0][1]===entries[1][1])throw Error('Неоднозначный разделитель CSV (используйте TSV или экранирование кавычками)');return entries[0][0]}
export function parseCSV(s,sep=delimiter(s)){
 if(!s.length)return [];
 let rows=[],row=[],field='',q=false,closed=false,started=false,cells=0;
 const cell=()=>{if(++cells>MAX_CELLS)throw Error('Слишком много ячеек');row.push(field);field='';closed=false;started=false;if(row.length>MAX_COLS)throw Error('Слишком много столбцов')};
 const line=()=>{cell();rows.push(row);row=[];if(rows.length>MAX_ROWS)throw Error('Слишком много строк')};
 for(let i=0;i<s.length;i++){let c=s[i];
  if(q){if(c==='"'){if(s[i+1]==='"'){field+='"';i++}else{q=false;closed=true}}else field+=c;continue}
  if(c===sep){cell();continue}
  if(c==='\r'||c==='\n'){line();if(c==='\r'&&s[i+1]==='\n')i++;continue}
  if(closed)throw Error('Символ после закрывающей кавычки CSV');
  if(c==='"'){if(started)throw Error('Кавычка внутри неэкранированного поля CSV');q=true;started=true;continue}
  started=true;field+=c;
 }
 if(q)throw Error('Незакрытые кавычки CSV');
 if(started||closed||row.length||field.length)line();shape(rows);return rows;
}
export function parseJSON(s){
 let val;try{val=JSON.parse(s)}catch{throw Error('Некорректный JSON')}
 if(!Array.isArray(val))throw Error('JSON должен быть массивом строк-таблиц или объектов');
 let rows;
 if(val.every(Array.isArray))rows=val.map(r=>r.map(scalar));
 else if(val.every(v=>v&&typeof v==='object'&&!Array.isArray(v))){
  const headers=[...new Set(val.flatMap(v=>Object.keys(v)))];if(headers.length>MAX_COLS||(val.length+1)*headers.length>MAX_CELLS)throw Error('Таблица слишком велика');
  rows=[headers,...val.map(v=>headers.map(h=>Object.hasOwn(v,h)?scalar(v[h]):null))];
 }else throw Error('Смешанные или вложенные структуры JSON не поддерживаются');
 shape(rows);return rows;
}
export function csvValue(v){if(v===null)return '';let s=String(v);
 // CSV is opened by spreadsheets; prevent interpreting text as a formula.
 if(typeof v==='string'&&(/^[\t\r\n]/.test(s)||/^\s*[=+\-@＝＋－＠]/u.test(s)&&!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(s)))throw Error('Потенциальная формула в текстовой ячейке: экспорт CSV/TSV отклонён, используйте XLSX или JSON');
 return s;
}
export function serializeCSV(rows,sep){
 const format=v=>{const s=csvValue(v);return /["\r\n]/.test(s)||s.includes(sep)?'"'+s.replaceAll('"','""')+'"':s};
 return '\uFEFF'+rows.map(r=>r.map(format).join(sep)).join('\r\n')+(rows.length?'\r\n':'');
}
let xlsx;
async function excel(){return xlsx??=await import('./vendor/sheetjs/xlsx.mjs')}
// SheetJS can omit a formula cell entirely if its cached <v> is absent.
// Check source XML before parsing so an uncached numeric formula cannot become
// a successful null export. Explicit empty cached text is still valid.
function assertFormulaCache(xml){
 const formulas=/<(?:[\w.-]+:)?f(?:[\s/>])/g;let expected=0;for(const _ of xml.matchAll(formulas))if(++expected>MAX_CELLS)throw Error('Слишком много формул');if(!expected)return;
 const cell=/<(?:[\w.-]+:)?c((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*>([\s\S]*?)<\/(?:[\w.-]+:)?c\s*>/g;
 const value=/<(?:[\w.-]+:)?v(?:\s+[^<>]*?)?\s*(?:\/>|>([^<]*)<\/(?:[\w.-]+:)?v\s*>)/g;let found=0;
 for(const [,attrs,body] of xml.matchAll(cell)){
  let count=0;for(const _ of body.matchAll(formulas))if(++count>1)throw Error('Непроверенная структура формул XLSX');if(!count)continue;found+=count;
  const values=[...body.matchAll(value)],text=/\s+t\s*=\s*["']str["']/.test(attrs);
  if(count!==1||values.length!==1||!text&&!(values[0][1]??'').trim())throw Error('Формула без сохранённого результата: пересчитайте книгу в Excel');
 }
 if(found!==expected)throw Error('Непроверенная структура формул XLSX');
}
async function readXlsx(bytes){
 const content=unpackZip(bytes,{limit:32*MiB});
 if(!content.some(x=>x.name==='[Content_Types].xml')||!content.some(x=>x.name==='xl/workbook.xml'))throw Error('ZIP не является обычной книгой XLSX');
 if(content.some(x=>/vbaProject|externalLinks\//i.test(x.name)))throw Error('Книги с макросами или внешними ссылками не поддерживаются');
 for(const f of content)if(/\.(xml|rels)$/i.test(f.name)&&/<!DOCTYPE|<!ENTITY/i.test(new TextDecoder().decode(f.bytes)))throw Error('XML с DTD запрещён');
 let xmlCells=0;
 for(const f of content)if(/^xl\/worksheets\/[^/]+\.xml$/i.test(f.name)){const xml=new TextDecoder().decode(f.bytes);assertFormulaCache(xml);for(const _ of xml.matchAll(/<(?:[\w.-]+:)?c(?:[\s/>])/g)){if(++xmlCells>MAX_CELLS)throw Error('Слишком много ячеек в книге')}}
 const X=await excel(),safe=packZip(content),wb=X.read(safe,{type:'array',cellFormula:true,cellDates:false,cellStyles:false,cellHTML:false,cellText:false});
 if(wb.SheetNames.length>20)throw Error('Максимум 20 листов');
 let total=0;return wb.SheetNames.map(name=>{const ws=wb.Sheets[name];if(!ws['!ref'])return {name,rows:[],formulas:0};
  const r=X.utils.decode_range(ws['!ref']);const n=r.e.r-r.s.r+1,m=r.e.c-r.s.c+1;
  if(n<1||m<1||n>MAX_ROWS||m>MAX_COLS||!Number.isSafeInteger(n*m)||(total+=n*m)>MAX_CELLS)throw Error('Размер листов превышает предел');
  const rows=Array.from({length:n},()=>Array(m).fill(null));let formulas=0;
  for(const key of Object.keys(ws)){if(key[0]==='!')continue;const c=X.utils.decode_cell(key),v=ws[key];if(c.r<r.s.r||c.r>r.e.r||c.c<r.s.c||c.c>r.e.c)throw Error('Ячейка вне области листа');
   if(v.f||v.F){formulas++;if(v.v===undefined||v.v===null||v.t==='z')throw Error('Формула без сохранённого результата: пересчитайте книгу в Excel')}
   if(v.t==='e')throw Error('Ячейка содержит ошибку Excel');if(v.t!=='z')rows[c.r-r.s.r][c.c-r.s.c]=scalar(v.v??null);
  }return {name,rows,formulas};
 });
}
async function writeXlsx(rows){
 const X=await excel();const {rows:n,cols:m}=shape(rows);for(const row of rows)for(const v of row)if(typeof v==='string'&&v.length>32767)throw Error('Excel: текст ячейки длиннее 32 767 символов');const wb=X.utils.book_new(),ws=X.utils.aoa_to_sheet(rows);if(n&&m)ws['!ref']=X.utils.encode_range({s:{r:0,c:0},e:{r:n-1,c:m-1}});X.utils.book_append_sheet(wb,ws,'Sheet1');return new Uint8Array(X.write(wb,{type:'array',bookType:'xlsx',compression:true}));
}
const mime={CSV:'text/csv;charset=utf-8',TSV:'text/tab-separated-values;charset=utf-8',JSON:'application/json',XLSX:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ZIP:'application/zip'};
const safeName=s=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,100)||'file';
export async function convertData({input,type,target,name,remaining=100*MiB,zipCodec=null,csvCodec=null,xlsxCodec=null,xlsxReader=null,jsonReader=null}){
 const b=new Uint8Array(input),base=safeName(name.replace(/\.[^.]+$/,''));
 if(type==='ZIP'&&target==='Извлечь'){
  const files=unpackZip(b,{limit:Math.min(remaining,60*MiB),maxEntries:100,codec:zipCodec});let seen=new Set();if(!files.length)throw Error('ZIP не содержит файлов');
  return files.map((f,i)=>{let n=safeName(f.name.split('/').pop());if(seen.has(n.toLowerCase()))n=(i+1)+'-'+n;while(seen.has(n.toLowerCase()))n='_'+n;seen.add(n.toLowerCase());return {name:n,bytes:f.bytes,mime:'application/octet-stream',metadata:{kind:'archive',note:'Путь в ZIP: '+f.name+' · CRC32 проверен'}}});
 }
 if(typeof csvCodec==='function'&&type!=='XLSX'&&type!=='JSON')csvCodec=await csvCodec();
 let sheets,nativeTable=null,sourceSep=null,nativeReader=false,directJSON=null,jsonFrame=null,nativeJsonXlsx=false;
 if(type==='XLSX'){
  if(xlsxReader){try{let codec=typeof xlsxReader==='function'?await xlsxReader():xlsxReader;if(codec){sheets=codec.readAll?codec.readAll(b):[codec.read(b)];nativeReader=true}}catch{}}
  xlsxReader=null;if(!nativeReader)sheets=await readXlsx(b);if(typeof csvCodec==='function')csvCodec=await csvCodec();
 }
 else if(type==='JSON'){
  const source=decode(b),rows=parseJSON(source);
  if(jsonReader&&['CSV','TSV'].includes(target))try{
   const codec=typeof jsonReader==='function'?await jsonReader():jsonReader;
   if(codec){
    const sep=target==='TSV'?'\t':',',normalized=rows.map(r=>r.map(csvValue));
    const candidate=codec.writeDelimited(b,sep);verifyCSVWritten(candidate,normalized,sep);
    directJSON=candidate;
   }
  }catch{}
  if(jsonReader&&target==='XLSX'&&xlsxCodec)try{
   const codec=typeof jsonReader==='function'?await jsonReader():jsonReader;
   if(codec)jsonFrame=codec.xlsxFrame(b);
  }catch{}
  jsonReader=null;if(!directJSON&&typeof csvCodec==='function'&&['CSV','TSV'].includes(target))csvCodec=await csvCodec();sheets=[{rows}];
 }
 else if(type==='TSV'||type==='CSV'){const source=decode(b),sep=type==='TSV'?'\t':delimiter(source);sourceSep=sep;
  if(csvCodec)try{nativeTable=csvCodec.parse(b,source,sep)}catch{nativeTable=null}
  sheets=[{rows:nativeTable?nativeTable.rows:parseCSV(source,sep)}];
 }
 else throw Error('Неподдерживаемый тип таблицы');
 // Release the parsing codec and its intermediate JSON before loading the
 // XLSX writer; only the validated rows are required by the next stage.
 if(target==='XLSX'){csvCodec=null;if(nativeTable)nativeTable.json=null;if(typeof xlsxCodec==='function')xlsxCodec=await xlsxCodec()}
 const output=[];let total=0;
 for(let i=0;i<sheets.length;i++){
  const {name:sheet,rows,formulas=0}=sheets[i],dimensions=shape(rows);
  let bytes,nativeWriter=false,nativeXlsx=false;if(target==='XLSX'){
   if(xlsxCodec&&jsonFrame)try{bytes=xlsxCodec.writeVerifiedFrame(jsonFrame,rows);nativeXlsx=true;nativeJsonXlsx=true}catch{}
   jsonFrame=null;
   if(!nativeXlsx&&xlsxCodec)try{const candidate=xlsxCodec.write(rows);await verifyXLSX(candidate,rows);bytes=candidate;nativeXlsx=true}catch{}
   if(!nativeXlsx)bytes=await writeXlsx(rows);
  }else if(target==='JSON')bytes=nativeTable?nativeTable.json:encode(JSON.stringify(rows));else if(target==='CSV'||target==='TSV'){
   const sep=target==='TSV'?'\t':',';
   if(directJSON){bytes=directJSON;nativeWriter=true}
   else if(csvCodec){const normalized=rows.map(r=>r.map(csvValue));
    try{bytes=sourceSep!==null?csvCodec.writeSource(b,normalized,sourceSep,sep):csvCodec.writeRows(normalized,sep);nativeWriter=true}catch{}
   }
   if(!nativeWriter)bytes=encode(serializeCSV(rows,sep));
  }else throw Error('Неизвестный формат таблицы');
  total+=bytes.length;if(total>remaining)throw Error('Результаты превышают предел');
  const suffix=sheets.length>1?'-'+(i+1)+'-'+safeName(sheet):'';
  output.push({name:base+suffix+'.'+target.toLowerCase(),bytes,mime:mime[target],metadata:{kind:'table',...dimensions,...(nativeTable?{engine:'blood-csv'}:nativeWriter?{engine:'blood-csv-write'}:{}),...(nativeWriter?{writer:directJSON?'blood-json':'blood-csv'}:nativeXlsx?{writer:'blood-xlsx',engine:'blood-xlsx'}:{}),...(nativeReader?{reader:'blood-xlsx',engine:'blood-xlsx-read'}:directJSON?{reader:'blood-json',engine:'blood-json-pipeline'}:nativeJsonXlsx?{reader:'blood-json',engine:'blood-json-xlsx-pipeline'}:{}),note:(nativeTable?'Blood: проверены все исходные строковые значения. ':'')+(nativeWriter?'Blood: запись CSV/TSV проверена побайтно. ':'')+(nativeXlsx?'Blood: XLSX записан и проверен по всем ячейкам. ':'')+(nativeReader?'Blood: XLSX прочитан и проверен по всем ячейкам. ':'')+(directJSON||nativeJsonXlsx?'Blood: JSON прочитан и проверен по всем ячейкам. ':'')+(sheet?'Лист: '+sheet+'. ':'')+'Только значения; форматирование и формулы не переносятся.'+(formulas?' Сохранённые результаты формул: '+formulas+'.':'')}});
 }
 return output;
}
export function packData(files,remaining=100*MiB,zipCodec=null){const bytes=packZip(files.map(f=>({name:f.name,bytes:new Uint8Array(f.input)})),zipCodec);if(bytes.length>remaining)throw Error('Архив превышает лимит результатов');return [{name:'zerotrace.zip',bytes,mime:mime.ZIP,metadata:{kind:'archive',note:files.length+' файлов, исходные байты без изменения'}}]}
