import {openZip} from './zip-core.js?v=0221';
import {imageInfo,MiB,MAX_FILE} from './formats.js?v=007';

export function browseZip(bytes,codec=null){
 if(bytes.byteLength>MAX_FILE)throw Error('Архив больше 30 МиБ');
 const archive=openZip(bytes,{limit:60*MiB,maxEntries:100,codec});
 const paths=new Map();
 for(const entry of archive.entries){
  const path=entry.directory?entry.name.slice(0,-1):entry.name;
  const parts=path.split('/');
  for(let n=1;n<parts.length;n++){
   const parent=parts.slice(0,n).join('/');
   if(paths.get(parent)?.directory===false)throw Error('ZIP: конфликт имени папки и файла');
   if(!paths.has(parent))paths.set(parent,{directory:true,path:parent,size:0,name:parts[n-1]});
  }
  const prev=paths.get(path);
  if(prev&&(!prev.directory||!entry.directory))throw Error('ZIP: конфликт имени папки и файла');
  paths.set(path,{...entry,path,name:parts.at(-1)});
 }
 return {entries:[...paths.values()],extract(index){
  const e=archive.entries[index];
  if(!e||e.directory)throw Error('Выберите файл');
  return archive.extract(index);
 }};
}

// Never render active content. HTML, SVG and scripts may only be downloaded;
// ordinary text is rendered via textContent. Preview limits are independent
// of the full file download limit.
export function previewOf(bytes,name){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
 const jpg=b[0]===255&&b[1]===216&&b[2]===255;
 if((png||jpg)&&b.length<=8*MiB){
  try{
   const i=imageInfo(b,png?'PNG':'JPEG');
   if(i.width<=8192&&i.height<=8192&&i.width*i.height<=12000000)
    return {kind:'image',mime:png?'image/png':'image/jpeg',width:i.width,height:i.height};
  }catch{}
 }
 if(/\.(txt|md|csv|tsv|json|log|ini|yaml|yml|xml|html?|svg|js|css)$/i.test(name)&&b.length<=256*1024){
  try{
   const content=new TextDecoder('utf-8',{fatal:true}).decode(b);
   if(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(content))return {kind:'text',content};
  }catch{}
 }
 return {kind:'none'};
}
