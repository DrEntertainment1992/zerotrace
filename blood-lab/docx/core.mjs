import {unpackZip} from '../../zip-core.js?v=0188';
const MiB=1048576,MAX=8*MiB,fail=()=>{throw Error('Blood DOCX: неподдерживаемая структура документа')};
export const DOCX_HASH='2a3c46814bf8e19071f4cd8cb2ec8ea4b3fe9e7443403aa798213cf6982d0857';
const WORD=new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main']);
const dec=new TextDecoder('utf-8',{fatal:true});
const propRoots=new Set(['pPr','rPr','tblPr','tblGrid','trPr','tcPr','sectPr']);
const props=new Set(('pStyle outlineLvl numPr ilvl numId spacing ind jc keepNext keepLines pageBreakBefore widowControl contextualSpacing bidi snapToGrid suppressLineNumbers suppressAutoHyphens textAlignment rPr rStyle rFonts b bCs i iCs u strike dstrike color highlight sz szCs lang noProof vanish webHidden smallCaps caps vertAlign position kern rtl cs shd fitText tblStyle tblW tblLook tblLayout tblInd tblCellMar tblBorders tblpPr tblOverlap gridCol trHeight cantSplit tblHeader tcW gridSpan vMerge hMerge vAlign tcBorders tcMar top bottom left right start end insideH insideV headerReference footerReference pgSz pgMar cols col docGrid titlePg pgNumType type paperSrc lnNumType pgBorders').split(' '));
function entities(s){
 if(s.includes('\r')||s.includes(']]>')||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s))fail();
 if(!s.includes('&'))return s;
 const chunks=s.split('&');let out=chunks[0];
 for(let i=1;i<chunks.length;i++){const m=/^(amp|lt|gt|quot|apos|#(?:[0-9]{1,8}|x[0-9a-fA-F]{1,6}));/.exec(chunks[i]);if(!m)fail();
  let ch;if(m[1][0]==='#'){const v=m[1][1]==='x'?parseInt(m[1].slice(2),16):Number(m[1].slice(1));if(v!==9&&v!==10&&v!==13&&(v<32||v>0x10ffff||v>=0xd800&&v<=0xdfff||v===0xfffe||v===0xffff))fail();ch=String.fromCodePoint(v)}else ch={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[m[1]];
  out+=ch+chunks[i].slice(m[0].length);
 }return out;
}
function attributes(s){
 const a=Object.create(null),re=/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/gy;let p=0;
 while(p<s.length){re.lastIndex=p;const m=re.exec(s);if(!m||Object.hasOwn(a,m[1]))fail();a[m[1]]=entities(m[2]??m[3]);p=re.lastIndex}
 return a;
}
// A separate bounded lexical/structural walk verifies the native output
// incrementally; it does not invoke Saxes or construct a second document tree.
export function verifyDocxText(xml,output){
 xml=xml.replace(/^\uFEFF?<\?xml version=(?:"1\.0"|'1\.0') encoding=(?:"UTF-8"|'UTF-8')(?: standalone=(?:"yes"|'yes'))?\?>\s*/,'');
 const token=/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/gy;
 let i=0,p=0,stack=[],root=false,body=false,paragraph=null,list=false,blocks=0,rows=0,cells=0,paras=0,textLen=0;
 const ns=new Map([['xml','http://www.w3.org/XML/1998/namespace']]);
 const take=s=>{if(!output.startsWith(s,p))fail();p+=s.length};
 const plain=()=>stack.some(v=>propRoots.has(v));
 function open(n,a){
  const parent=stack.at(-1),inProp=plain();
  if(n==='document'){if(root||parent||!WORD.has(a['xmlns:w']))fail();root=true;for(const [k,v] of Object.entries(a))if(k.startsWith('xmlns:')){if(!v||ns.has(k.slice(6)))fail();ns.set(k.slice(6),v)}}
  else if(!root||!parent)fail();
  for(const k of Object.keys(a)){
   if(k==='xmlns'||k.startsWith('xmlns:')){if(n!=='document')fail();continue}
   if(k.includes(':')&&!ns.has(k.split(':')[0]))fail();
  }
  if(n==='document')return;
  if(inProp){
   if(propRoots.has(n)){if(!(n==='rPr'&&parent==='pPr'||n==='sectPr'&&parent==='pPr'))fail()}
   else if(!props.has(n))fail();
   if(n==='numPr'){if(parent!=='pPr'||paragraph===null)fail();list=true}
   return;
  }
  if(n==='body'){if(parent!=='document'||body)fail();body=true}
  else if(n==='p'){if(parent!=='body'&&parent!=='tc'||paragraph!==null)fail();paragraph=[];list=false}
  else if(n==='tbl'){if(parent!=='body')fail();if(blocks++)take('\n');rows=0}
  else if(n==='tr'){if(parent!=='tbl')fail();if(rows++)take('\n');cells=0}
  else if(n==='tc'){if(parent!=='tr')fail();if(cells++)take('\t');paras=0}
  else if(n==='r'){if(parent!=='p'&&parent!=='hyperlink')fail()}
  else if(n==='hyperlink'){if(parent!=='p')fail()}
  else if(n==='t'||n==='tab'||n==='br'||n==='cr'){if(parent!=='r'||paragraph===null)fail();if(n!=='t')paragraph.push(n==='tab'?'\t':'\n')}
  else if(propRoots.has(n)){const allowed={pPr:['p'],rPr:['r'],tblPr:['tbl'],tblGrid:['tbl'],trPr:['tr'],tcPr:['tc'],sectPr:['body']};if(!allowed[n].includes(parent))fail()}
  else if(['bookmarkStart','bookmarkEnd','proofErr'].includes(n)){if(parent!=='p')fail()}
  else fail();
 }
 function close(n){
  if(n==='p'){
   if(paragraph===null)fail();const s=(list?'• ':'')+paragraph.join('');const cell=stack.includes('tc');
   if(cell){if(paras++){take('\n');textLen++}}else if(blocks++)take('\n');
   take(s);textLen+=s.length;paragraph=null;list=false;
  }
  if(blocks>20000||textLen>MAX)fail();
 }
 while(i<xml.length){
  if(xml[i]!=='<'){const e=xml.indexOf('<',i),end=e<0?xml.length:e,raw=xml.slice(i,end);if(stack.at(-1)==='t'){if(paragraph===null)fail();paragraph.push(entities(raw))}else if(!/^[\t\r\n ]*$/.test(raw))fail();i=end;continue}
  token.lastIndex=i;const m=token.exec(xml);if(!m||!m[2].startsWith('w:'))fail();i=token.lastIndex;const n=m[2].slice(2);
  if(m[1]){if(m[3]||m[4]||stack.pop()!==n)fail();close(n)}
  else{if(stack.length>=100)fail();open(n,attributes(m[3]));if(m[4])close(n);else stack.push(n)}
 }
 if(stack.length||!root||!body||paragraph!==null||!blocks||p!==output.length)fail();return {blocks};
}
export function docxSource(input){
 if(!(input instanceof Uint8Array)||input.length>8*MiB)fail();
 const entries=unpackZip(input,{limit:32*MiB,maxEntries:300}),file=entries.find(x=>x.name==='word/document.xml'),types=entries.find(x=>x.name==='[Content_Types].xml');
 if(!file||!types||file.bytes.length>MAX||entries.some(x=>/vbaProject/i.test(x.name)))fail();
 const xml=dec.decode(file.bytes),ct=dec.decode(types.bytes);
 if(/<!DOCTYPE|<!ENTITY/i.test(xml)||/<!DOCTYPE|<!ENTITY/i.test(ct)||!ct.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'))fail();
 const ignored=entries.filter(x=>/^word\/(?:media\/|header\d|footer\d|footnotes|endnotes)/i.test(x.name)).length;
 return {xml,size:file.bytes.length,ignored};
}
export async function makeBloodDOCX(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==DOCX_HASH)fail();
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail();const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 return {read(input){
  const source=docxSource(input),cap=Math.min(8468608,source.size+80000),p=e.blood_alloc(input.length,16)>>>0;if(!p)fail();let q=0;
  try{q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+input.length,q+cap)>e.memory.buffer.byteLength)fail();new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.docx_to_text(p,input.length,q,cap);if(n<0||n>cap)fail();
   const result=new Uint8Array(e.memory.buffer,q,n).slice();verifyDocxText(source.xml,dec.decode(result));return {bytes:result,ignored:source.ignored};
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
 },convert({input,name,remaining=100*MiB}){
  const {bytes,ignored}=this.read(new Uint8Array(input)),base=(name.replace(/\.[^.]+$/,'')||'document').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);
  if(bytes.length>remaining)throw Error('Результат превышает предел');
  return [{name:base+'.txt',bytes,mime:'text/plain;charset=utf-8',metadata:{kind:'document',engine:'blood-docx',note:'Blood: текст DOCX прочитан и проверен. Текст и базовая структура: абзацы, заголовки, таблицы. Изображения, точное оформление, ссылки и макросы не переносятся.'+(ignored?' Пропущены нетекстовые или дополнительные элементы: '+ignored+'.':'')}}];
 },get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodDOCX(){try{const r=await fetch(new URL('./docx.wasm?v=0214',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodDOCX(await r.arrayBuffer())}catch{return null}}
