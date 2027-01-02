const MAX=8*1048576,dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}),fail=()=>{throw Error('Blood HTML: неподдерживаемая структура документа')};
export const HTML_HASH='caaea57ee441b907480b135816185439366dd94cc5e1b19ac09ed563424847d1';
// The complete previous HTML5 parser supplies the expected logical blocks.
// Validate each logical string and delimiter without serializing a second
// output buffer. This also covers browser repairs and character references.
export function verifyHtmlText(blocks,output){
 let p=0;const take=s=>{if(!output.startsWith(s,p))fail();p+=s.length};
 for(let i=0;i<blocks.length;i++){
  if(i)take('\n');const b=blocks[i];
  if(b.kind==='p')take(b.text);
  else if(b.kind==='table'){for(let r=0;r<b.rows.length;r++){if(r)take('\n');for(let c=0;c<b.rows[r].length;c++){if(c)take('\t');take(b.rows[r][c])}}}
  else fail();
 }
 if(p!==output.length)fail();return true;
}
// Narrow, independently checked grammar: exact static ZeroTrace envelope
// or a fragment of explicit p/h1–6/table/tr/td/th elements, text and br.
// No attributes, implicit closing tags, nested blocks or arbitrary markup.
// HTML5 repairs and richer entities must use the full Parse5 verifier.
const header='<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Документ ZeroTrace</title><style>body{font:16px/1.6 system-ui;max-width:760px;margin:2em auto;padding:0 1em;color:#20242a}table{border-collapse:collapse;max-width:100%}td{border:1px solid #bbb;padding:.4em;vertical-align:top}p{white-space:pre-wrap}</style></head><body>\n';
const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
function simpleText(s){
 s=s.replaceAll('\r\n','\n').replaceAll('\r','\n').replaceAll('<br>','\n');
 if(s.includes('<')||s.includes('\0')||/&(?!(?:amp|lt|gt|quot|apos|#[0-9]{1,8}|#x[0-9a-fA-F]{1,6});)/.test(s))fail();
 if(s.includes('&'))s=s.replace(/&(amp|lt|gt|quot|apos|#[0-9]{1,8}|#x[0-9a-fA-F]{1,6});/g,(_m,n)=>{
  if(n[0]!=='#')return named[n];const v=n[1]==='x'?parseInt(n.slice(2),16):Number(n.slice(1));
  if(v===0||v>0x10ffff||v>=0xd800&&v<=0xdfff||v>=0x80&&v<=0x9f)fail();return String.fromCodePoint(v);
 });
 return s.replace(/[ \t\f]+/g,' ').replace(/ *\n */g,'\n').trim();
}
export function verifySimpleHtml(input,output){
 const source=dec.decode(input).replace(/^\uFEFF/,'');let i=0,p=0,count=0,size=0;
 const envelope=source.startsWith(header);if(envelope)i=header.length;
 const ws=/[\t\r\n\f ]*/y,block=/<(p|h[1-6])>/y,cell=/<(td|th)>/y;
 const skip=()=>{ws.lastIndex=i;ws.exec(source);i=ws.lastIndex};
 const start=s=>source.startsWith(s,i),need=s=>{if(!start(s))fail();i+=s.length};
 const take=s=>{if(!output.startsWith(s,p))fail();p+=s.length};
 const begin=()=>{if(count++)take('\n');if(count>20000)fail()};
 const value=s=>{size+=s.length;if(size>MAX)fail();take(s)};
 const body=tag=>{const end='</'+tag+'>',e=source.indexOf(end,i);if(e<0)fail();const s=simpleText(source.slice(i,e));i=e+end.length;return s};
 skip();
 while(i<source.length&&!(envelope&&start('</body></html>'))){
  block.lastIndex=i;const m=block.exec(source);
  if(m){i=block.lastIndex;const s=body(m[1]);if(s||m[1]==='p'){begin();value(s)}}
  else if(start('<table>')){
   need('<table>');skip();let rows=0;const section=start('<tbody>');if(section){need('<tbody>');skip()}
   while(start('<tr>')){
    if(rows++)take('\n');else begin();if(rows>50000)fail();need('<tr>');skip();let cols=0;
    while(true){cell.lastIndex=i;const c=cell.exec(source);if(!c)break;i=cell.lastIndex;if(cols++)take('\t');if(cols>512)fail();value(body(c[1]));skip()}
    need('</tr>');skip();
   }
   if(section){need('</tbody>');skip()}need('</table>');
  }else fail();
  skip();
 }
 if(envelope)need('</body></html>');skip();
 if(i!==source.length||p!==output.length||!count)fail();return true;
}
export async function makeBloodHTML(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==HTML_HASH)fail();
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail();const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 const readNative=input=>{
  if(!(input instanceof Uint8Array)||!input.length||input.length>MAX)fail();
  const cap=Math.min(8500000,input.length+80000),p=e.blood_alloc(input.length,16)>>>0;if(!p)fail();let q=0;
  try{q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+input.length,q+cap)>e.memory.buffer.byteLength)fail();new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=e.html_to_txt(p,input.length,q,cap);if(n<0||n>cap)fail();
   const result=new Uint8Array(e.memory.buffer,q,n);return result.slice();
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,input.length)}
 };return {readFast(input){const result=readNative(input);verifySimpleHtml(input,dec.decode(result));return result},read(input,blocks){if(!Array.isArray(blocks)||!blocks.length||blocks.length>20000)fail();const result=readNative(input);verifyHtmlText(blocks,dec.decode(result));return result},get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodHTML(){try{const r=await fetch(new URL('./html.wasm?v=0219',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodHTML(await r.arrayBuffer())}catch{return null}}
