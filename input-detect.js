import {detectBytes,limits} from './formats.js?v=007';
import {checkConverterSize} from './converter-limits.mjs?v=017';
const textTypes={csv:'CSV',tsv:'TSV',json:'JSON',txt:'TXT',html:'HTML',htm:'HTML'};
const textChoices=['TXT','CSV','TSV','JSON','HTML'];
const ext=name=>name.split('.').pop().toLowerCase();
async function zipType(file){
 // Read only the bounded ZIP end record and directory. No decompression.
 const length=Math.min(file.size,65557),tail=new Uint8Array(await file.slice(file.size-length).arrayBuffer()),d=new DataView(tail.buffer);
 let e=-1;for(let p=tail.length-22;p>=0;p--)if(d.getUint32(p,true)===0x06054b50&&p+22+d.getUint16(p+20,true)===tail.length){e=p;break}
 if(e<0)return 'ZIP';const count=d.getUint16(e+10,true),bytes=d.getUint32(e+12,true),offset=d.getUint32(e+16,true);
 if(count>300||bytes>1024*1024||offset+bytes!==file.size-length+e||d.getUint16(e+4,true)||d.getUint16(e+6,true)||count!==d.getUint16(e+8,true))return 'ZIP';
 const b=new Uint8Array(await file.slice(offset,offset+bytes).arrayBuffer()),v=new DataView(b.buffer),names=new Set();let p=0;
 for(let i=0;i<count;i++){if(p+46>b.length||v.getUint32(p,true)!==0x02014b50)return 'ZIP';const n=v.getUint16(p+28,true),x=v.getUint16(p+30,true),c=v.getUint16(p+32,true),end=p+46+n+x+c;if(end>b.length)return 'ZIP';names.add(new TextDecoder().decode(b.subarray(p+46,p+46+n)));p=end}
 if(p!==b.length||!names.has('[Content_Types].xml'))return 'ZIP';
 if(names.has('ppt/presentation.xml')||[...names].some(n=>/vbaProject\.bin$/i.test(n)))return 'Office (не поддерживается)';
 if(names.has('word/document.xml')&&!names.has('xl/workbook.xml'))return 'DOCX';
 if(names.has('xl/workbook.xml')&&!names.has('word/document.xml'))return 'XLSX';
 return 'ZIP';
}
export async function inspectInput(file,policy=limits()){
 checkConverterSize(file.size,undefined,policy);
 const b=new Uint8Array(await file.slice(0,Math.min(file.size,16384)).arrayBuffer());
 const magic=detectBytes(b,'');
 if(magic==='ZIP'){checkConverterSize(file.size,'ZIP',policy);return {type:await zipType(file),method:'структура архива'}}
 if(magic!=='Неизвестный'){checkConverterSize(file.size,magic,policy);return {type:magic,method:'сигнатура',...(magic==='PNG'&&b.length>=29?{depth:b[24]}:{})}}
 checkConverterSize(file.size,'TXT',policy);
 let content;try{content=new TextDecoder('utf-8',{fatal:true}).decode(b,{stream:b.length<file.size})}catch{return {type:null,choices:[]}}
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(content))return {type:null,choices:[]};
 const declared=textTypes[ext(file.name)];if(declared)return {type:declared,method:'расширение и UTF-8'};
 if(/^\s*(?:<!doctype\s+html|<html\b)/i.test(content))return {type:'HTML',method:'структура текста'};
 return {type:null,choices:textChoices,method:'текст UTF-8: требуется уточнение'};
}
