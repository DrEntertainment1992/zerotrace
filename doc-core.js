import {parse,SaxesParser} from './vendor/document-parsers/parsers.mjs';
import {unpackZip,packZip} from './zip-core.js?v=0220';
const MiB=1024**2, MAX_TEXT=8*MiB, MAX_BLOCKS=20000;
const encoder=new TextEncoder(), enc=s=>encoder.encode(s);
function text(bytes){if(bytes.length>MAX_TEXT)throw Error('Текст документа больше 8 МБ');try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw Error('Требуется UTF-8 / UTF-8 BOM')}}
const xmlEscape=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const htmlEscape=xmlEscape;
const para=(text,level=0)=>({kind:'p',text,level});
function validate(blocks){let size=0;if(blocks.length>MAX_BLOCKS)throw Error('Слишком много блоков документа');for(const b of blocks){if(b.kind==='p')size+=b.text.length;else for(const row of b.rows)for(const c of row)size+=c.length}if(size>MAX_TEXT)throw Error('Документ слишком велик');return blocks}
const WORD_NS=new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main']);
export function parseDocx(raw){
 const entries=unpackZip(raw,{limit:32*MiB,maxEntries:300}),file=entries.find(x=>x.name==='word/document.xml');
 if(!file||!entries.some(x=>x.name==='[Content_Types].xml'))throw Error('ZIP не является документом DOCX');
 if(entries.some(x=>/vbaProject/i.test(x.name)))throw Error('Документы с макросами не поддерживаются');
 const xml=text(file.bytes);if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML с DTD запрещён');
 let blocks=[],paragraph=null,table=null,row=null,cell=null,depth=0,body=false,skip=0,inT=0,ignored=0;
 const push=b=>{blocks.push(b);if(blocks.length>MAX_BLOCKS)throw Error('Слишком много блоков документа')};
 const parser=new SaxesParser({xmlns:true});
 parser.on('error',e=>{throw Error('Повреждён XML документа: '+e.message)});
 parser.on('doctype',()=>{throw Error('DTD запрещён')});
 parser.on('opentag',tag=>{if(++depth>100)throw Error('Слишком глубокий XML');if(!WORD_NS.has(tag.uri))return;
  const n=tag.local;if(n==='body'){body=true;return}if(!body)return;
  if(skip){if(n==='del'||n==='drawing'||n==='object'||n==='pict')skip++;return}
  if(['del','drawing','object','pict'].includes(n)){skip++;ignored++;return}
  const attr=name=>Object.values(tag.attributes).find(a=>a.local===name&&WORD_NS.has(a.uri))?.value;
  if(n==='tbl'){if(table)throw Error('Вложенные таблицы DOCX не поддерживаются');table=[]}
  else if(n==='tr'&&table)row=[];
  else if(n==='tc'&&row)cell=[];
  else if(n==='p')paragraph=para('');
  else if(n==='pStyle'&&paragraph){const v=attr('val')||'',m=v.match(/^(?:Heading|Заголовок)\s*([1-6])$/i);if(m)paragraph.level=+m[1];}
  else if(n==='outlineLvl'&&paragraph){const v=attr('val');if(/^[0-5]$/.test(v||''))paragraph.level=+v+1;}
  else if(n==='numPr'&&paragraph)paragraph.list=true;
  else if(n==='t'&&paragraph)inT++;
  else if(paragraph&&(n==='br'||n==='cr'))paragraph.text+='\n';
  else if(paragraph&&n==='tab')paragraph.text+='\t';
 });
 const appendText=s=>{if(body&&!skip&&paragraph&&inT)paragraph.text+=s};
 parser.on('text',appendText);parser.on('cdata',appendText);
 parser.on('closetag',tag=>{depth--;if(!WORD_NS.has(tag.uri)||!body)return;const n=tag.local;
  if(skip){if(['del','drawing','object','pict'].includes(n))skip--;return}
  if(n==='t'&&paragraph)inT=Math.max(0,inT-1);
  if(n==='p'&&paragraph){if(paragraph.list)paragraph.text='• '+paragraph.text;if(cell)cell.push(paragraph.text);else push(paragraph);paragraph=null;inT=0}
  else if(n==='tc'&&cell&&row){row.push(cell.join('\n'));cell=null}
  else if(n==='tr'&&row&&table){table.push(row);row=null}
  else if(n==='tbl'&&table){push({kind:'table',rows:table});table=null}
  else if(n==='body')body=false;
 });
 parser.write(xml).close();
 if(!blocks.length)throw Error('В документе нет извлекаемого текста');
 return {blocks:validate(blocks),ignored:ignored+entries.filter(x=>/^word\/(?:media\/|header\d|footer\d|footnotes|endnotes)/i.test(x.name)).length};
}
const omit=new Set(['script','style','iframe','object','embed','template','svg','math','head','noscript','img','video','audio','canvas','input','button','select','textarea']);
const blockTags=new Set(['p','h1','h2','h3','h4','h5','h6','li','pre','blockquote','div','section','article','main','aside','header','footer','address','figure','figcaption','ul','ol','dl','dt','dd','hr']);
function htmlText(n,depth=0){if(depth>100)throw Error('Слишком глубокий HTML');if(n.nodeName==='#text')return n.value;if(omit.has(n.tagName))return '';if(n.tagName==='br')return '\n';return (n.childNodes||[]).map(c=>htmlText(c,depth+1)).join('')}
export function parseHtml(raw){
 const root=parse(text(raw),{scriptingEnabled:false});let blocks=[],ignored=0,buf='';
 const push=b=>{blocks.push(b);if(blocks.length>MAX_BLOCKS)throw Error('Слишком много блоков документа')};
 const clean=s=>s.replace(/[ \t\f]+/g,' ').replace(/ *\n */g,'\n').trim();
 const flush=()=>{const t=clean(buf);if(t)push(para(t));buf=''};
 const walk=(n,depth=0)=>{if(depth>100)throw Error('Слишком глубокий HTML');const tag=n.tagName;
 if(omit.has(tag)){if(tag!=='head')ignored++;return}
 if(n.nodeName==='#text'){buf+=n.value;return}if(tag==='br'){buf+='\n';return}
 if(tag==='table'){flush();const rows=[];const scan=(node,d=0)=>{if(d>50)throw Error('Слишком глубокая таблица');if(node.tagName==='tr'){rows.push((node.childNodes||[]).filter(c=>c.tagName==='td'||c.tagName==='th').map(c=>clean(htmlText(c))))}else if(node!==n&&node.tagName==='table')throw Error('Вложенные таблицы не поддерживаются');else for(const c of node.childNodes||[])scan(c,d+1)};scan(n);if(rows.length)push({kind:'table',rows});return}
 if(/^h[1-6]$/.test(tag||'')||['p','li','pre','blockquote','dt','dd'].includes(tag)){flush();let t=tag==='pre'?htmlText(n):clean(htmlText(n));if(t||tag==='p')push(para((tag==='li'?'• ':'')+t,/^h[1-6]$/.test(tag)?+tag[1]:0));return}
 if(blockTags.has(tag))flush();for(const c of n.childNodes||[])walk(c,depth+1);if(blockTags.has(tag))flush();
 };walk(root);flush();if(!blocks.length)throw Error('В HTML нет извлекаемого текста');return {blocks:validate(blocks),ignored};
}
export function plainDoc(blocks){return blocks.map(b=>b.kind==='p'?b.text:b.rows.map(row=>row.join('\t')).join('\n')).join('\n')}
export function htmlDoc(blocks){
 const t=s=>htmlEscape(s).replaceAll('\n','<br>');return '<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Документ ZeroTrace</title><style>body{font:16px/1.6 system-ui;max-width:760px;margin:2em auto;padding:0 1em;color:#20242a}table{border-collapse:collapse;max-width:100%}td{border:1px solid #bbb;padding:.4em;vertical-align:top}p{white-space:pre-wrap}</style></head><body>\n'+blocks.map(b=>{if(b.kind==='p'){const tag=b.level?'h'+b.level:'p';return '<'+tag+'>'+t(b.text)+'</'+tag+'>'}return '<table>'+b.rows.map(row=>'<tr>'+row.map(c=>'<td>'+t(c)+'</td>').join('')+'</tr>').join('')+'</table>'}).join('\n')+'\n</body></html>';
}
function docxP(s,level=0){
 const parts=String(s).split(/(\n|\t)/).map(v=>v==='\n'?'<w:br/>':v==='\t'?'<w:tab/>':'<w:t xml:space="preserve">'+xmlEscape(v)+'</w:t>').join('');
 const size=level?Math.max(28,44-4*level):0;return '<w:p>'+(level?'<w:pPr><w:spacing w:before="180" w:after="120"/><w:outlineLvl w:val="'+(level-1)+'"/></w:pPr>':'')+'<w:r>'+(level?'<w:rPr><w:b/><w:sz w:val="'+size+'"/></w:rPr>':'')+parts+'</w:r></w:p>';
}
function docxTable(b){
 const cols=b.rows.reduce((max,r)=>Math.max(max,r.length),1),grid='<w:tblGrid>'+Array.from({length:cols},()=>'<w:gridCol w:w="'+Math.max(1,Math.floor(9638/cols))+'"/>').join('')+'</w:tblGrid>';
 return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="AAAAAA"/>').join('')+'</w:tblBorders></w:tblPr>'+grid+b.rows.map(row=>'<w:tr>'+(row.length<cols?'<w:trPr><w:gridAfter w:val="'+(cols-row.length)+'"/></w:trPr>':'')+row.map(c=>'<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>'+docxP(c)+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';
}
export function makeDocx(blocks){
 const body=blocks.map(b=>b.kind==='p'?docxP(b.text,b.level):docxTable(b)).join('');
 const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const parts={
 '[Content_Types].xml':head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 '_rels/.rels':head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
 'word/document.xml':head+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>'
 };return packZip(Object.entries(parts).map(([name,value])=>({name,bytes:enc(value)})));
}
export async function convertDocument({input,type,target,name,remaining=100*MiB,docxWriter=null,htmlReader=null}){
 const raw=new Uint8Array(input),base=(name.replace(/\.[^.]+$/,'')||'document').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);
 // The strict HTML subset is parsed natively and verified without building
 // a second HTML tree. If either pass rejects it, keep the full HTML5 path.
 let codec=null,frame=null,fastFrame=false,doc=null;
 if(type==='HTML'&&['TXT','DOCX'].includes(target)&&htmlReader)try{
  codec=typeof htmlReader==='function'?await htmlReader():htmlReader;
  if(codec&&target==='TXT'){const bytes=codec.readFast(raw);if(bytes.length>remaining)throw Error('Результат превышает предел');
   return [{name:base+'.txt',bytes,mime:'text/plain;charset=utf-8',metadata:{kind:'document',engine:'blood-html-fast',note:'Blood: HTML прочитан и проверен. Текст и базовая структура: абзацы, заголовки, таблицы. Изображения, точное оформление, ссылки и макросы не переносятся.'}}]}
  else if(codec&&target==='DOCX'&&docxWriter){const r=codec.readBlocksFast(raw);frame=r.frame;doc={blocks:r.blocks,ignored:0};fastFrame=true}
 }catch{}
 if(!doc){if(type==='DOCX')doc=parseDocx(raw);else if(type==='HTML')doc=parseHtml(raw);else if(type==='TXT'){doc={blocks:validate(text(raw).replaceAll('\r\n','\n').replaceAll('\r','\n').split('\n').map(s=>para(s))),ignored:0}}else throw Error('Неизвестный формат документа')}
 const {blocks,ignored}=doc;let bytes,mime,native=false,htmlNative=false,nativeFrame=false;
 if(target==='TXT'){if(type==='HTML'&&htmlReader)try{if(codec){bytes=codec.read(raw,blocks);htmlNative=true}}catch{};if(!htmlNative)bytes=enc(plainDoc(blocks));mime='text/plain;charset=utf-8'}else if(target==='HTML'){bytes=enc(htmlDoc(blocks));mime='text/html;charset=utf-8'}else if(target==='DOCX'){
  if(docxWriter&&['TXT','HTML'].includes(type))try{
   const writer=typeof docxWriter==='function'?await docxWriter():docxWriter;
   if(writer){
    if(type==='TXT')bytes=writer.writeText(raw,blocks);
    else{
     if(!frame&&codec)try{frame=codec.readBlocks(raw,blocks).frame}catch{}
     if(frame)try{bytes=writer.writeFrame(frame,blocks);nativeFrame=true}catch{}
     if(!bytes)bytes=writer.writeBlocks(blocks);
    }
    native=true;
   }
  }catch{}
  if(!native)bytes=makeDocx(blocks);mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document'}else throw Error('Неизвестный формат');
 if(bytes.length>remaining)throw Error('Результат превышает предел');
 return [{name:base+'.'+target.toLowerCase(),bytes,mime,metadata:{kind:'document',...(nativeFrame?{engine:fastFrame?'blood-docx-pipeline-fast':'blood-docx-pipeline'}:native?{engine:'blood-docx-write'}:htmlNative?{engine:'blood-html-read'}:{}),note:(nativeFrame?'Blood: HTML прочитан и DOCX создан, оба этапа проверены. ':native?'Blood: DOCX создан и проверен. ':htmlNative?'Blood: HTML прочитан и проверен. ':'')+'Текст и базовая структура: абзацы, заголовки, таблицы. Изображения, точное оформление, ссылки и макросы не переносятся.'+(ignored?' Пропущены нетекстовые или дополнительные элементы: '+ignored+'.':'')}}];
}
