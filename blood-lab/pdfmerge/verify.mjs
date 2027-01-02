import {PDFDict,PDFArray,PDFRawStream,PDFRef,PDFName} from '../../vendor/pdf-lib/pdf-lib.mjs';
const name=s=>PDFName.of(s),fail=s=>{throw Error('Blood PDF merge: '+s)};
const EXCLUDE=new Set(['/Parent','/Resources','/MediaBox','/CropBox','/BleedBox','/TrimBox','/ArtBox','/Rotate','/UserUnit']);
const catalogKeys=new Set(['/Type','/Pages','/PageMode','/Metadata','/Lang']);
export function allowNativePDF(pdf){
 const c=pdf.catalog;
 if(c.keys().some(k=>!catalogKeys.has(k.toString()))||c.has(name('PageMode'))&&pdf.context.lookup(c.get(name('PageMode')))?.toString()!=='/UseNone')return false;
 for(const p of pdf.getPages()){
  if(p.node.has(name('AA'))||p.node.has(name('B')))return false;
  if(p.node.has(name('Annots'))){const a=pdf.context.lookup(p.node.get(name('Annots')));if(!(a instanceof PDFArray)||a.size()!==0)return false}
 }
 return true;
}
function shape(page){return [page.getMediaBox(),page.getCropBox(),page.getBleedBox(),page.getTrimBox(),page.getArtBox(),page.getRotation().angle,page.doc.context.lookup(page.node.get(name('UserUnit')))?.toString()??'1']}
function resolve(ctx,o){for(let i=0;o instanceof PDFRef;i++){if(i>=32)fail('ссылки');o=ctx.lookup(o)}return o}
function compareContext(aCtx,bCtx,budget){
 const done=new WeakMap(),active=new WeakMap();
 function compare(a,b,depth=0){
  if(depth>40||++budget.visits>400000)fail('сложность графа');
  a=resolve(aCtx,a);b=resolve(bCtx,b);
  if(!a||!b)fail('неразрешённая ссылка');
  const compound=a instanceof PDFDict||a instanceof PDFArray||a instanceof PDFRawStream;
  if(!compound){if(b instanceof PDFDict||b instanceof PDFArray||b instanceof PDFRawStream||a.constructor!==b.constructor||a.toString()!==b.toString())fail('значение объекта');return}
  if(done.get(a)?.has(b))return;if(active.get(a)?.has(b))fail('цикл графа');
  if(!active.has(a))active.set(a,new WeakSet());active.get(a).add(b);
  if(a instanceof PDFRawStream){
   if(!(b instanceof PDFRawStream))fail('тип потока');const x=a.getContents(),y=b.getContents();
   budget.bytes+=x.length;if(budget.bytes>32*1024**2||x.length!==y.length)fail('размер потока');
   for(let i=0;i<x.length;i++)if(x[i]!==y[i])fail('изменён поток');
   compare(a.dict,b.dict,depth+1);
  }else if(a instanceof PDFArray){
   if(!(b instanceof PDFArray)||a.size()!==b.size())fail('массив');
   for(let i=0;i<a.size();i++)compare(a.get(i),b.get(i),depth+1);
  }else{
   if(!(b instanceof PDFDict))fail('словарь');const ak=a.keys(),bk=b.keys();
   if(ak.length!==bk.length)fail('ключи словаря');
   for(const k of ak){if(!b.has(k))fail('ключ словаря');compare(a.get(k),b.get(k),depth+1)}
  }
  active.get(a).delete(b);if(!done.has(a))done.set(a,new WeakSet());done.get(a).add(b);
 }
 return compare;
}
export function verifyMergedPDF(sources,out){
 if(out.catalog.keys().some(k=>!['/Type','/Pages'].includes(k.toString())))fail('каталог результата');
 const budget={visits:0,bytes:0};let index=0;
 if(out.getPageCount()!==sources.reduce((sum,pdf)=>sum+pdf.getPageCount(),0))fail('число страниц');
 for(const pdf of sources){
  if(!allowNativePDF(pdf))fail('неподдерживаемая структура');
  const compare=compareContext(pdf.context,out.context,budget);
  for(const a of pdf.getPages()){
   const b=out.getPage(index++);if(JSON.stringify(shape(a))!==JSON.stringify(shape(b)))fail('размер или ориентация');
   const resA=a.node.Resources(),resB=b.node.Resources();
   if(resA||resB)compare(resA,resB);
   const keysA=a.node.keys().filter(k=>!EXCLUDE.has(k.toString())),keysB=b.node.keys().filter(k=>!EXCLUDE.has(k.toString()));
   if(keysA.length!==keysB.length)fail('ключи страницы');
   for(const k of keysA){if(!b.node.has(k))fail('ключ страницы');compare(a.node.get(k),b.node.get(k))}
  }
 }
 return {pages:index,verifiedStreamBytes:budget.bytes};
}
