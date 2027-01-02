import {openZip} from '../../zip-core.js?v=0222';
const MiB=1048576,MAX=8*MiB,fail=()=>{throw Error('Blood DOCX: неподдерживаемая структура документа')};
export const DOCX_HASH='7bb972a40530507a252dfe0b97c575a88427139d310bee24d8e279fa73147993';
const WORD=new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main']);
const dec=new TextDecoder('utf-8',{fatal:true});
const propRoots=new Set(['pPr','rPr','tblPr','tblGrid','trPr','tcPr','sectPr']);
const props=new Set(('pStyle outlineLvl numPr ilvl numId spacing ind jc keepNext keepLines pageBreakBefore widowControl contextualSpacing bidi snapToGrid suppressLineNumbers suppressAutoHyphens textAlignment rPr rStyle rFonts b bCs i iCs u strike dstrike color highlight sz szCs lang noProof vanish webHidden smallCaps caps vertAlign position kern rtl cs shd fitText tblStyle tblW tblLook tblLayout tblInd tblCellMar tblBorders tblpPr tblOverlap gridCol gridBefore gridAfter trHeight cantSplit tblHeader tcW gridSpan vMerge hMerge vAlign tcBorders tcMar top bottom left right start end insideH insideV headerReference footerReference pgSz pgMar cols col docGrid titlePg pgNumType type paperSrc lnNumType pgBorders').split(' '));
function entities(s){
 if(s.includes('\r')||s.includes(']]>')||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s))fail();
 if(!s.includes('&'))return s;
 const chunks=s.split('&');let out=chunks[0];
 for(let i=1;i<chunks.length;i++){const m=/^(amp|lt|gt|quot|apos|#(?:[0-9]{1,8}|x[0-9a-fA-F]{1,6}));/.exec(chunks[i]);if(!m)fail();
  let ch;if(m[1][0]==='#'){const v=m[1][1]==='x'?parseInt(m[1].slice(2),16):Number(m[1].slice(1));if(v!==9&&v!==10&&v!==13&&(v<32||v>0x10ffff||v>=0xd800&&v<=0xdfff||v===0xfffe||v===0xffff))fail();ch=String.fromCodePoint(v)}else ch={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[m[1]];
  out+=ch+chunks[i].slice(m[0].length);
 }return out;
}
const EMPTY=Object.freeze(Object.create(null)),QNAME=/^[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?$/;
const XML_NS='http://www.w3.org/XML/1998/namespace',XMLNS_NS='http://www.w3.org/2000/xmlns/';
function attributes(s){
 if(!s)return EMPTY;
 const a=Object.create(null),re=/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/gy;let p=0;
 while(p<s.length){re.lastIndex=p;const m=re.exec(s);if(!m||!QNAME.test(m[1])||Object.hasOwn(a,m[1]))fail();a[m[1]]=entities(m[2]??m[3]);p=re.lastIndex}
 return a;
}
const htmlHead='<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Документ ZeroTrace</title><style>body{font:16px/1.6 system-ui;max-width:760px;margin:2em auto;padding:0 1em;color:#20242a}table{border-collapse:collapse;max-width:100%}td{border:1px solid #bbb;padding:.4em;vertical-align:top}p{white-space:pre-wrap}</style></head><body>\n';
const htmlTail='\n</body></html>';
const htmlEntities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;','\n':'<br>'};
const htmlText=s=>s.replace(/[&<>"'\n\x00-\x08\x0b\x0c\x0e-\x1f]/g,c=>htmlEntities[c]??'');
export function verifyTxtHtml(input,output){
 const lines=dec.decode(input).replaceAll('\r\n','\n').replaceAll('\r','\n').split('\n');if(lines.length>20000)fail();
 let p=0;const take=s=>{if(!output.startsWith(s,p))fail();p+=s.length};take(htmlHead);
 for(let i=0;i<lines.length;i++){if(i)take('\n');take('<p>'+htmlText(lines[i])+'</p>')}
 take(htmlTail);if(p!==output.length)fail();return true;
}
// A separate bounded lexical/structural walk verifies the native output
// incrementally; it does not invoke Saxes or construct a second document tree.
export function verifyDocxText(xml,output,html=false){
 xml=xml.replace(/^\uFEFF?<\?xml version=(?:"1\.0"|'1\.0') encoding=(?:"UTF-8"|'UTF-8')(?: standalone=(?:"yes"|'yes'))?\?>\s*/,'');
 const token=/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/gy;
 let i=0,p=0,stack=[],root=false,body=false,paragraph=null,list=false,blocks=0,rows=0,cells=0,paras=0,textLen=0,propDepth=0,inCell=false,level=0;
 const ns=new Map([['xml',XML_NS]]);
 const take=s=>{if(!output.startsWith(s,p))fail();p+=s.length};
 if(html)take(htmlHead);
 function open(n,a){
  const parent=stack.at(-1),inProp=propDepth>0;
  if(n==='document'){if(root||parent||!WORD.has(a['xmlns:w']))fail();root=true;for(const [k,v] of Object.entries(a))if(k.startsWith('xmlns:')){const prefix=k.slice(6);if(!v||ns.has(prefix)||prefix==='xmlns'||v===XML_NS||v===XMLNS_NS)fail();ns.set(prefix,v)}else if(k==='xmlns'&&(v===XML_NS||v===XMLNS_NS))fail()}
  else if(!root||!parent)fail();
  if(a!==EMPTY){
   const expanded=new Set();
   for(const k of Object.keys(a)){
    if(k==='xmlns'||k.startsWith('xmlns:')){if(n!=='document')fail();continue}
    const at=k.indexOf(':'),prefix=at<0?'':k.slice(0,at),local=at<0?k:k.slice(at+1),uri=prefix?ns.get(prefix):'';
    if(prefix&&!uri)fail();const identity=uri+'\0'+local;if(expanded.has(identity))fail();expanded.add(identity);
   }
  }
  if(n==='document')return;
  if(inProp){
   if(propRoots.has(n)){if(!(n==='rPr'&&parent==='pPr'||n==='sectPr'&&parent==='pPr'))fail()}
   else if(!props.has(n))fail();
   if(n==='numPr'){if(parent!=='pPr'||paragraph===null)fail();list=true}
   if(html&&paragraph!==null&&(n==='pStyle'||n==='outlineLvl')){
    const v=Object.entries(a).find(([k])=>{const i=k.indexOf(':');return i>0&&k.slice(i+1)==='val'&&WORD.has(ns.get(k.slice(0,i)))})?.[1]||'';
    if(n==='pStyle'){const m=v.match(/^(?:Heading|Заголовок)\s*([1-6])$/i);if(m)level=+m[1]}
    else if(/^[0-5]$/.test(v))level=+v+1;
   }
   return;
  }
  if(n==='body'){if(parent!=='document'||body)fail();body=true}
  else if(n==='p'){if(parent!=='body'&&parent!=='tc'||paragraph!==null)fail();paragraph=[];list=false;level=0}
  else if(n==='tbl'){if(parent!=='body')fail();if(blocks++)take('\n');rows=0;if(html)take('<table>')}
  else if(n==='tr'){if(parent!=='tbl')fail();if(html){rows++;take('<tr>')}else if(rows++)take('\n');cells=0}
  else if(n==='tc'){if(parent!=='tr')fail();if(html){cells++;take('<td>')}else if(cells++)take('\t');paras=0;inCell=true}
  else if(n==='r'){if(parent!=='p'&&parent!=='hyperlink')fail()}
  else if(n==='hyperlink'){if(parent!=='p')fail()}
  else if(n==='t'||n==='tab'||n==='br'||n==='cr'){if(parent!=='r'||paragraph===null)fail();if(n!=='t')paragraph.push(n==='tab'?'\t':'\n')}
  else if(propRoots.has(n)){const allowed={pPr:['p'],rPr:['r'],tblPr:['tbl'],tblGrid:['tbl'],trPr:['tr'],tcPr:['tc'],sectPr:['body']};if(!allowed[n].includes(parent))fail()}
  else if(['bookmarkStart','bookmarkEnd','proofErr'].includes(n)){if(parent!=='p')fail()}
  else fail();
 }
 function close(n){
  if(n==='p'){
   if(paragraph===null)fail();const s=(list?'• ':'')+paragraph.join('');
   if(inCell){if(paras++){take(html?'<br>':'\n');textLen++}}else if(blocks++)take('\n');
   if(html){if(inCell)take(htmlText(s));else{const tag=level?'h'+level:'p';take('<'+tag+'>'+htmlText(s)+'</'+tag+'>')}}else take(s);
   textLen+=s.length;paragraph=null;list=false;
  }
  if(n==='tc'){if(html)take('</td>');inCell=false}if(html&&n==='tr')take('</tr>');if(html&&n==='tbl')take('</table>');
  if(blocks>20000||textLen>MAX)fail();
 }
 while(i<xml.length){
  if(xml[i]!=='<'){const e=xml.indexOf('<',i),end=e<0?xml.length:e,raw=xml.slice(i,end);if(stack.at(-1)==='t'){if(paragraph===null)fail();paragraph.push(entities(raw))}else if(!/^[\t\r\n ]*$/.test(raw))fail();i=end;continue}
  token.lastIndex=i;const m=token.exec(xml);if(!m||!m[2].startsWith('w:'))fail();i=token.lastIndex;const n=m[2].slice(2);
  if(m[1]){if(m[3]||m[4]||stack.pop()!==n)fail();if(propRoots.has(n))propDepth--;close(n)}
  else{
   if(stack.length>=100)fail();
   // Common single qualified attributes cannot rebind namespaces or
   // duplicate an expanded name. Avoid building a map for each text run.
   const raw=m[3],fast=n!=='document'&&!(html&&(n==='pStyle'||n==='outlineLvl'))&&/^ (?:w:[A-Za-z_][\w.-]*|xml:space)="[^"&<\r\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]*"$/.test(raw);
   open(n,fast?EMPTY:attributes(raw));if(m[4])close(n);else{stack.push(n);if(propRoots.has(n))propDepth++}
  }
 }
 if(html)take(htmlTail);if(stack.length||!root||!body||paragraph!==null||!blocks||p!==output.length)fail();return {blocks};
}
export function docxSource(input){
 if(!(input instanceof Uint8Array)||input.length>8*MiB)fail();
 const archive=openZip(input,{limit:32*MiB,maxEntries:300}),entries=archive.entries,file=entries.find(x=>x.name==='word/document.xml'),types=entries.find(x=>x.name==='[Content_Types].xml');
 if(!file||!types||file.directory||types.directory||file.size>MAX||entries.some(x=>/vbaProject/i.test(x.name)))fail();
 // The document itself is inflated exactly once in Blood. All other ZIP
 // entries are still inflated and CRC-checked through the existing reader.
 for(const entry of entries){if(entry.index!==file.index&&entry.index!==types.index)archive.extract(entry.index)}
 const ct=dec.decode(archive.extract(types.index));
 if(/<!DOCTYPE|<!ENTITY/i.test(ct)||!ct.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'))fail();
 const ignored=entries.filter(x=>!x.directory&&/^word\/(?:media\/|header\d|footer\d|footnotes|endnotes)/i.test(x.name)).length;
 return {archive,index:file.index,size:file.size,ignored};
}
export async function makeBloodDOCX(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==DOCX_HASH)fail();
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail();const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 return {read(input,html=false){
  const source=docxSource(input),cap=4+source.size+(html?Math.min(24*MiB,2*source.size+1024*1024):Math.min(8468608,source.size+80000)),p=e.blood_alloc(input.length,16)>>>0;if(!p)fail();let q=0;
  try{q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+input.length,q+cap)>e.memory.buffer.byteLength)fail();new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=(html?e.docx_to_html_frame:e.docx_to_frame)(p,input.length,q,cap);if(n<4+source.size||n>cap)fail();
   const len=new DataView(e.memory.buffer,q,4).getUint32(0,true);if(len!==source.size)fail();
   const xmlBytes=new Uint8Array(e.memory.buffer,q+4,len);source.archive.verify(source.index,xmlBytes);
   const xml=dec.decode(xmlBytes);if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail();
   const result=new Uint8Array(e.memory.buffer,q+4+len,n-4-len);verifyDocxText(xml,dec.decode(result),html);
   return {bytes:result.slice(),ignored:source.ignored};
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
 },readTextHtml(input){
  if(!(input instanceof Uint8Array)||input.length>MAX)fail();
  const cap=Math.min(24*MiB,2*input.length+160000),alloc=Math.max(1,input.length),p=e.blood_alloc(alloc,16)>>>0;if(!p)fail();let q=0;
  try{q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+alloc,q+cap)>e.memory.buffer.byteLength)fail();new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.txt_to_html(p,input.length,q,cap);if(n<256||n>cap)fail();
   const result=new Uint8Array(e.memory.buffer,q,n);verifyTxtHtml(input,dec.decode(result));return {bytes:result.slice(),ignored:0};
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,alloc)}
 },convert({input,name,type='DOCX',target='TXT',remaining=100*MiB}){
  if(!['TXT','HTML'].includes(target)||!['TXT','DOCX'].includes(type)||type==='TXT'&&target!=='HTML')fail();
  const raw=new Uint8Array(input),html=target==='HTML';
  const {bytes,ignored}=type==='TXT'?this.readTextHtml(raw):this.read(raw,html),base=(name.replace(/\.[^.]+$/,'')||'document').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);
  if(bytes.length>remaining)throw Error('Результат превышает предел');
  return [{name:base+(html?'.html':'.txt'),bytes,mime:html?'text/html;charset=utf-8':'text/plain;charset=utf-8',metadata:{kind:'document',engine:html?'blood-html':'blood-docx',note:(html?'Blood: HTML создан и проверен. ':'Blood: текст DOCX прочитан и проверен. ')+'Текст и базовая структура: абзацы, заголовки, таблицы. Изображения, точное оформление, ссылки и макросы не переносятся.'+(ignored?' Пропущены нетекстовые или дополнительные элементы: '+ignored+'.':'')}}];
 },get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodDOCX(){try{const r=await fetch(new URL('./docx.wasm?v=0222',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodDOCX(await r.arrayBuffer())}catch{return null}}
