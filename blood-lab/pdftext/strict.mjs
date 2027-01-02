// Independent deliberately narrow PDF verifier. Only the exact classic-xref
// flat-page ReportLab-shaped envelope and a single ordinary horizontal
// Helvetica text object per page are accepted. Producer strings do not grant
// trust: all offsets, objects, page references, operators and text are checked.
import {verifyPDFTextPages} from './core.mjs?v=0224';
const MiB=1048576,MAX=4*MiB,OUT=8*MiB,STREAM=1*MiB;
const fail=s=>{throw Error('Strict PDF: '+s)};
const ws=s=>s.replace(/^[\x09\x0a\x0d\x20]+|[\x09\x0a\x0d\x20]+$/g,'').replace(/[\x09\x0a\x0d\x20]+/g,' ');
const numeral='(?:0|[1-9][0-9]{0,4})(?:\\.[0-9]{1,6})?';
const widths=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const literal='\\((?:[\\x20-\\x27\\x2a-\\x5b\\x5d-\\x7e]|\\\\[()\\\\])*\\)';
const infoPattern=new RegExp('^<< /Author '+literal+' /CreationDate '+literal+' /Creator '+literal+' /Keywords '+literal+' /ModDate '+literal+' /Producer '+literal+' /Subject '+literal+' /Title '+literal+' /Trapped /False >>$');
function parseEnvelope(input){
 if(!(input instanceof Uint8Array)||input.length>MAX||input.length<100)fail('размер');
 // Latin-1 maps each source byte to exactly one UTF-16 code unit. Offsets
 // therefore are absolute byte positions even with binary Flate streams.
 const s=new TextDecoder('latin1',{ignoreBOM:true}).decode(input);
 const end=/startxref\n([0-9]{1,10})\n%%EOF\n?\n?$/.exec(s);if(!end)fail('окончание');
 const xref=Number(end[1]);if(xref<1||xref>=end.index)fail('xref');
 const head=/^xref\n0 ([0-9]{1,3})\n0000000000 65535 f \n/.exec(s.slice(xref));if(!head)fail('таблица xref');
 const count=Number(head[1]);if(count<8||count>66||count%2!==0)fail('число объектов');
 const n=(count-6)/2;if(n<1||n>30)fail('число страниц');
 const offsets=[0];let pos=xref+head[0].length;
 for(let i=1;i<count;i++){
  const m=/^([0-9]{10}) 00000 n \n/.exec(s.slice(pos,pos+20));if(!m)fail('запись xref');const at=Number(m[1]);
  if(at<=offsets[i-1]||at>=xref)fail('смещение объекта');offsets.push(at);pos+=20;
 }
 const trailer=ws(s.slice(pos,end.index).replace(/^% ReportLab generated PDF document -- digest \(opensource\)\n/m,'\n'));
 const trailerPattern=new RegExp('^trailer << /ID \\[<[0-9a-fA-F]{32}>[ ]?<[0-9a-fA-F]{32}>\\] /Info '+(n+4)+' 0 R /Root '+(n+3)+' 0 R /Size '+count+' >>$');
 if(!trailerPattern.test(trailer))fail('trailer');
 if(!/^%PDF-1\.[3-7]\n%[^\x00-\x7f]{4} ReportLab Generated PDF document \(opensource\)\n$/.test(s.slice(0,offsets[1])))fail('заголовок');
 const obj=i=>{
  const first=offsets[i],last=i+1<count?offsets[i+1]:xref,prefix=i+' 0 obj\n',suffix='\nendobj\n';
  if(!s.startsWith(prefix,first)||s.slice(last-suffix.length,last)!==suffix)fail('границы объекта');
  return {text:s.slice(first+prefix.length,last-suffix.length),offset:first+prefix.length};
 };
 if(ws(obj(1).text)!=='<< /F1 2 0 R >>'||ws(obj(2).text)!=='<< /BaseFont /Helvetica /Encoding /WinAnsiEncoding /Name /F1 /Subtype /Type1 /Type /Font >>')fail('шрифт');
 if(ws(obj(n+3).text)!=='<< /PageMode /UseNone /Pages '+(n+5)+' 0 R /Type /Catalog >>')fail('catalog');
 if(!infoPattern.test(ws(obj(n+4).text)))fail('info');
 const kids=Array.from({length:n},(_,i)=>(i+3)+' 0 R').join(' ');
 if(ws(obj(n+5).text)!=='<< /Count '+n+' /Kids [ '+kids+' ] /Type /Pages >>')fail('порядок страниц');
 const pages=[];
 for(let i=0;i<n;i++){
  const cid=n+6+i;
  const pagePattern=new RegExp('^<< /Contents '+cid+' 0 R /MediaBox \\[ 0 0 ('+numeral+') ('+numeral+') \\] /Parent '+(n+5)+' 0 R /Resources << /Font 1 0 R /ProcSet \\[ /PDF /Text /ImageB /ImageC /ImageI \\] >> /Rotate 0 /Trans << >> /Type /Page >>$');
  const box=pagePattern.exec(ws(obj(i+3).text));if(!box)fail('объект страницы');
  const width=Number(box[1]),height=Number(box[2]);if(width<72||height<72||width>2400||height>2400)fail('размер страницы');
  const stream=obj(cid),m=/^<<\n(?:\/Filter \[ \/FlateDecode \] )?\/Length ([0-9]{1,7})\n>>\nstream\n/.exec(stream.text);if(!m)fail('поток страницы');
  const len=Number(m[1]),start=stream.offset+m[0].length;
  if(len>STREAM||stream.text.slice(m[0].length+len)!=='endstream')fail('длина потока');
  pages.push({width,height,bytes:input.subarray(start,start+len),flate:m[0].includes('/FlateDecode')});
 }
 return pages;
}
async function inflateBounded(bytes){
 if(typeof DecompressionStream!=='function')fail('нет deflate');
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 const out=[];let total=0;try{
  while(true){const {done,value}=await stream.read();if(done)break;total+=value.length;if(total>STREAM){await stream.cancel();fail('лимит распаковки')}out.push(value)}
 }finally{stream.releaseLock()}
 const b=new Uint8Array(total);let p=0;for(const x of out){b.set(x,p);p+=x.length}return b;
}
function readPage(bytes,width,height){
 for(const b of bytes)if(b>126||b<32&&b!==10&&b!==13&&b!==9)fail('кодировка потока');
 const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 const prefix=/^1 0 0 1 0 0 cm  BT \/F1 12 Tf 14\.4 TL ET[\t\r\n ]+/.exec(s);if(!prefix)fail('начальная матрица');
 let p=prefix[0].length;if(p===s.length)return '';
 // One text object, one font, no spacing/color/transform changes, explicit
 // leading and Tj/T* pairs only. Non-empty printable ASCII lines, no
 // repeated/leading/trailing spaces. Keep every glyph inside the page with
 // a full font-size margin and each baseline clearly separated.
 const header=new RegExp('^BT 1 0 0 1 ('+numeral+') ('+numeral+') Tm /F1 ('+numeral+') Tf ('+numeral+') TL ('+numeral+') TL ').exec(s.slice(p));
 if(!header)fail('геометрия текста');p+=header[0].length;
 const [x,y,size,initial,leading]=header.slice(1).map(Number);
 if(size<6||size>32||x<size||y>height-size||y<size||initial!==size*1.2&&Math.abs(initial-size*1.2)>1e-8||leading<size*1.2||leading>size*3)fail('метрики текста');
 const line=/\(([^()\\\r\n]*)\) Tj T\* /y;
 const lines=[];
 while(!s.startsWith('ET',p)){
  line.lastIndex=p;const m=line.exec(s);if(!m)fail('оператор текста');const text=m[1];
  if(!text||text.trim()!==text||text.includes('  ')||!/^[A-Za-z0-9 .,;:!?_@+\-\/]+$/.test(text))fail('текстовая строка');
  let advance=0;for(const ch of text)advance+=widths[ch.charCodeAt(0)-32];
  if(x+advance*size/1000+size>width||y-lines.length*leading<size||lines.length>=200)fail('строка вне страницы');
  lines.push(text);p=line.lastIndex;
 }
 if(!lines.length||!/^ET[\t\r\n ]*$/.test(s.slice(p)))fail('конец текстового блока');
 return lines.join('\n');
}
export async function verifyStrictPDF(input,candidate){
 const specs=parseEnvelope(input),expected=[];let decoded=0,total=0;
 for(const p of specs){const bytes=p.flate?await inflateBounded(p.bytes):p.bytes;decoded+=bytes.length;if(decoded>16*MiB)fail('лимит потоков');
  const text=readPage(bytes,p.width,p.height);total+=text.length;if(total>OUT)fail('лимит текста');expected.push(text)}
 return verifyPDFTextPages(candidate,expected);
}
