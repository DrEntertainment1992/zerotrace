import {index} from './vendor/pdfjs/resources-index.js';
let pending=null;
async function resource(path){
 if(!Object.hasOwn(index,path))throw Error('Неизвестный ресурс PDF');
 if(!pending)pending=fetch(new URL('./vendor/pdfjs/resources.bin',import.meta.url),{credentials:'omit',cache:'force-cache'}).then(async r=>{if(!r.ok)throw Error('Ресурсы PDF недоступны');return new Uint8Array(await r.arrayBuffer())}).catch(e=>{pending=null;throw e});
 const all=await pending,[offset,length]=index[path];
 if(offset<0||length<1||offset+length>all.length)throw Error('Некорректный диапазон ресурса PDF');
 return all.slice(offset,offset+length);
}
export class PackedCMapReaderFactory{async fetch({name}){return {cMapData:await resource('cmaps/'+name+'.bcmap'),isCompressed:true}}}
export class PackedStandardFontDataFactory{async fetch({filename}){return resource('standard_fonts/'+filename)}}
