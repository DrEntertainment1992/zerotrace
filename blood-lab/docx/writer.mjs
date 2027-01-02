import {unpackZip} from '../../zip-core.js?v=0223';
const MiB=1048576,MAX=10*MiB,enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}),fail=()=>{throw Error('Blood DOCX: неподдерживаемый исходный текст')};
function valid(s){if(typeof s!=='string'||/[\u0000-\u0008\u000b-\u000f\u0010-\u001f\ufffe\uffff]/u.test(s)||/[\ud800-\udfff]/u.test(s))fail();return s}
export function frameDocx(blocks){
 if(!Array.isArray(blocks)||!blocks.length||blocks.length>20000)fail();
 // Use a single bounded output allocation, without producing a byte
 // array for every cell. Three bytes per UTF-16 code unit is a safe upper
 // bound (surrogate pairs use four bytes). Validate true encoded size.
 let size=4,cells=0,rows=0;
 const add=n=>{size=Math.min(MAX,size+n)};
 const strSize=s=>{valid(s);add(4+3*s.length)};
 for(const b of blocks){
  if(b.kind==='p'){if(!Number.isInteger(b.level)||b.level<0||b.level>6)fail();add(2);strSize(b.text)}
  else if(b.kind==='table'){if(!Array.isArray(b.rows)||(rows+=b.rows.length)>50000)fail();add(5);for(const r of b.rows){if(!Array.isArray(r)||r.length>512||(cells+=r.length)>250000)fail();add(4);for(const v of r)strSize(v)}}
  else fail();
 }
 const out=new Uint8Array(size),dv=new DataView(out.buffer);let p=0;
 const uint=n=>{if(p+4>size)fail();dv.setUint32(p,n,true);p+=4};
 const str=s=>{const start=p;if(p+4>size)fail();p+=4;const {read,written}=enc.encodeInto(s,out.subarray(p));if(read!==s.length)fail();dv.setUint32(start,written,true);p+=written};
 uint(blocks.length);
 for(const b of blocks){
  if(b.kind==="p"){if(p+2>size)fail();out[p++]=0;out[p++]=b.level;str(b.text)}
  else{if(p+1>size)fail();out[p++]=1;uint(b.rows.length);for(const r of b.rows){uint(r.length);for(const v of r)str(v)}}
 }
 if(p>size)fail();return out.subarray(0,p);
}
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',docHead=head+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',docTail='<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>';
const fixed={
 '[Content_Types].xml':head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 '_rels/.rels':head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
};
const entities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'};
const esc=s=>s.replace(/[&<>"']/g,c=>entities[c]);
const table='<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="AAAAAA"/>').join('')+'</w:tblBorders></w:tblPr>';
// Independent complete byte-to-XML verification; expected syntax is
// generated per logical block, not by making a second ZIP or DOCX.
export function verifyWrittenDocx(bytes,blocks){
 const parts=unpackZip(bytes,{limit:32*MiB,maxEntries:3});if(parts.length!==3)fail();
 for(const [name,value] of Object.entries(fixed)){const f=parts.find(x=>x.name===name);if(!f||dec.decode(f.bytes)!==value)fail()}
 const f=parts.find(x=>x.name==='word/document.xml');if(!f||f.bytes.length>24000000)fail();const xml=dec.decode(f.bytes);let p=0;
 const take=s=>{if(!xml.startsWith(s,p))fail();p+=s.length};
 function para(s,level=0){
  valid(s);take('<w:p>');if(level)take('<w:pPr><w:spacing w:before="180" w:after="120"/><w:outlineLvl w:val="'+(level-1)+'"/></w:pPr>');
  take('<w:r>');if(level)take('<w:rPr><w:b/><w:sz w:val="'+Math.max(28,44-4*level)+'"/></w:rPr>');
  // Common paragraph/cell path avoids split arrays and iterators. Scan
  // separators only when present and compare every empty segment as before.
  const part=v=>take('<w:t xml:space="preserve">'+esc(v)+'</w:t>');
  if(!/[\n\t]/.test(s))part(s);
  else{let start=0;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c===9||c===10){part(s.slice(start,i));take(c===10?'<w:br/>':'<w:tab/>');start=i+1}}part(s.slice(start))}
  take('</w:r></w:p>');
 }
 take(docHead);
 for(const b of blocks){
  if(b.kind==='p')para(b.text,b.level);
  else if(b.kind==='table'){take(table);const cols=b.rows.reduce((max,r)=>Math.max(max,r.length),1);take('<w:tblGrid>');for(let i=0;i<cols;i++)take('<w:gridCol w:w="'+Math.max(1,Math.floor(9638/cols))+'"/>');take('</w:tblGrid>');for(const r of b.rows){take('<w:tr>');if(r.length<cols)take('<w:trPr><w:gridAfter w:val="'+(cols-r.length)+'"/></w:trPr>');for(const v of r){take('<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>');para(v);take('</w:tc>')}take('</w:tr>')}take('</w:tbl>')}else fail();
 }
 take(docTail);if(p!==xml.length)fail();return true;
}
export function writerAPI(e){
 const write=(input,blocks,plain)=>{
  if(!(input instanceof Uint8Array)||input.length>(plain?8*MiB:MAX))fail();
  const cap=Math.min(25*MiB,2*input.length+8*MiB),alloc=Math.max(1,input.length),p=e.blood_alloc(alloc,16)>>>0;if(!p)fail();let q=0;
  try{q=e.blood_alloc(cap,16)>>>0;if(!q||Math.max(p+alloc,q+cap)>e.memory.buffer.byteLength)fail();new Uint8Array(e.memory.buffer,p,input.length).set(input);
   const n=(plain?e.txt_to_docx:e.blocks_to_docx)(p,input.length,q,cap);if(n<256||n>cap)fail();
   const bytes=new Uint8Array(e.memory.buffer,q,n).slice();verifyWrittenDocx(bytes,blocks);return bytes;
  }finally{if(q)e.blood_free(q,cap);e.blood_free(p,alloc)}
 };
 return {writeText(input,blocks){for(const b of blocks){if(b.kind!=='p'||b.level!==0)fail();valid(b.text)}return write(input,blocks,true)},writeBlocks(blocks){return write(frameDocx(blocks),blocks,false)},writeFrame(frame,blocks){return write(frame,blocks,false)}};
}

export const DOCX_WRITE_HASH='28dba043f50b3150bf8e1e23b8b4064134d5b63bec6eeb6af65e91836296b2c4';
export async function makeBloodDOCXWriter(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(hash!==DOCX_WRITE_HASH)fail();
 const mod=await WebAssembly.compile(bytes);if(WebAssembly.Module.imports(mod).length)fail();const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();
 return {...writerAPI(e),get heapBytes(){return e.memory.buffer.byteLength}};
}
export async function loadBloodDOCXWriter(){try{const r=await fetch(new URL('./write/docx-write.wasm?v=0223',import.meta.url),{credentials:'same-origin'});if(!r.ok)return null;return await makeBloodDOCXWriter(await r.arrayBuffer())}catch{return null}}
