// Independent, deliberately narrow verifier for simple external one- or multi-sheet
// XLSX. Nothing unknown is interpreted as a cell: fail closed to SheetJS.
import {unpackZip} from '../../zip-core.js?v=0218';
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships',types='http://schemas.openxmlformats.org/package/2006/content-types';
const fail=()=>{throw Error('Blood XLSX: неподдерживаемая внешняя книга')},MiB=1048576;
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const allowed=new Set(['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/worksheets/sheet1.xml','xl/sharedStrings.xml','xl/styles.xml','xl/theme/theme1.xml','docProps/core.xml','docProps/app.xml','xl/metadata.xml']);
const sheetPath=n=>'xl/worksheets/sheet'+n+'.xml';
const sheetNumber=p=>Number(/^xl\/worksheets\/sheet([1-9]|1[0-9]|20)\.xml$/.exec(p)?.[1]||0);
const allowedPart=n=>allowed.has(n)||sheetNumber(n)>0;
function unescape(s){
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(s)||s.includes('\r')||s.includes(']]>')||s.includes('<')||/_x[0-9a-f]{4}_/iu.test(s))fail();
 const chunks=s.split('&');let out=chunks[0];
 for(let i=1;i<chunks.length;i++){const m=/^(amp|lt|gt|quot|apos|#(?:[0-9]{1,8}|x[0-9a-fA-F]{1,6}));/.exec(chunks[i]);if(!m)fail();
  let ch;if(m[1][0]==='#'){const v=m[1][1]==='x'?parseInt(m[1].slice(2),16):Number(m[1].slice(1));if(v!==9&&v!==10&&v!==13&&(v<32||v>0x10ffff||v>=0xd800&&v<=0xdfff||v===0xfffe||v===0xffff))fail();ch=String.fromCodePoint(v)}else ch={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[m[1]];
  out+=ch+chunks[i].slice(m[0].length);
 }
 if(/_x[0-9a-f]{4}_/iu.test(out))fail();return out;
}
function attrs(s){const o=Object.create(null),re=/\s+([A-Za-z_][\w:.-]*)="([^"<]*)"/gy;let p=0;while(p<s.length){re.lastIndex=p;const m=re.exec(s);if(!m||Object.hasOwn(o,m[1]))fail();o[m[1]]=unescape(m[2]);p=re.lastIndex}return o}
function withoutDecl(s){return s.replace(/^\uFEFF?<\?xml version="1\.0" encoding="UTF-8"(?: standalone="yes")?\?>\s*/,'')}
function nodes(s){
 s=withoutDecl(s);if(s.length>256*1024)fail();
 const re=/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*="[^"<]*")*)(\/?)>/gy,stack=[],out=[];let p=0;
 while(p<s.length){while(/\s/.test(s[p]||'')&&p<s.length)p++;if(p===s.length)break;re.lastIndex=p;const m=re.exec(s);if(!m)fail();p=re.lastIndex;
  if(m[1]){if(m[3]||m[4]||stack.pop()!==m[2])fail();continue}
  const a=attrs(m[3]),path=[...stack,m[2]].join('/');out.push({path,a});
  if(!m[4]){stack.push(m[2]);if(stack.length>12)fail()}
 }
 if(stack.length||!out.length||out.filter(x=>!x.path.includes('/')).length!==1)fail();return out;
}
function checkNodes(list,root,ns,paths){
 if(list[0].path!==root||list[0].a.xmlns!==ns)fail();
 for(const {path,a} of list){if(path!==root&&!paths.includes(path.slice(root.length+1)))fail();
  for(const [k,v] of Object.entries(a)){if(k==='xmlns'&&(path!==root||v!==ns))fail();if(k.startsWith('xmlns:')&&!['xmlns:r','xmlns:xsd','xmlns:xsi'].includes(k))fail();if(k==='xmlns:r'&&v!==rel)fail();if(k==='xmlns:xsd'&&v!=='http://www.w3.org/2001/XMLSchema')fail();if(k==='xmlns:xsi'&&v!=='http://www.w3.org/2001/XMLSchema-instance')fail()}
 }
}
function relations(s,root,expected,multi=false){
 const a=nodes(s);checkNodes(a,'Relationships',pkg,['Relationship']);const seen=new Set(),routes=new Map();
 for(const {a:v} of a.slice(1)){if(Object.keys(v).some(k=>!['Id','Type','Target'].includes(k))||!/^rId[1-9][0-9]*$/.test(v.Id)||seen.has(v.Id)||!v.Type||!v.Target)fail();seen.add(v.Id);
  const target=v.Target.startsWith('/')?v.Target.slice(1):root+v.Target;
  const worksheet=multi&&v.Type===rel+'/worksheet';const key=worksheet?v.Type+':'+target:v.Type;
  if(routes.has(key)||(!worksheet&&expected[v.Type]!==target)||worksheet&&!sheetNumber(target))fail();routes.set(key,{id:v.Id,target,type:v.Type});
 }return routes;
}
// Only the cell XF index is used; formatting is intentionally not exported.
// Date serials and masked numbers remain numeric, as in the old values-only
// path. Bounds are checked from the actual stylesheet; malformed styles fall back.
function styleCount(xml){
 const list=nodes(xml);if(list[0].path!=='styleSheet'||list[0].a.xmlns!==main)fail();
 for(const {path,a} of list)for(const [k,v] of Object.entries(a)){if(k==='xmlns'&&(path!=='styleSheet'||v!==main))fail();if(k.startsWith('xmlns:')&&!((k==='xmlns:r'&&v===rel)||(k==='xmlns:vt'&&path==='styleSheet'&&v==='http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes')))fail()}
 const xfs=list.filter(x=>x.path==='styleSheet/cellXfs');if(xfs.length!==1||!/^([1-9][0-9]{0,5})$/.test(xfs[0].a.count||''))fail();
 const n=Number(xfs[0].a.count);if(n>65536||list.filter(x=>x.path==='styleSheet/cellXfs/xf').length!==n)fail();return n;
}
const workbookType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',worksheetType='application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml',sstType='application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml';
export function externalPackage(bytes){
 const content=unpackZip(bytes,{limit:24*MiB,maxEntries:32}),files=new Map();
 for(const f of content){if(!allowedPart(f.name)||files.has(f.name))fail();const s=decoder.decode(f.bytes);if(/<!DOCTYPE|<!ENTITY/i.test(s))fail();files.set(f.name,s)}
 const required=['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/worksheets/sheet1.xml'];if(required.some(n=>!files.has(n)))fail();
 const ct=nodes(files.get(required[0]));checkNodes(ct,'Types',types,['Default','Override']);
 const overrides=new Map();for(const {path,a} of ct.slice(1)){if(path.endsWith('/Override')){if(!a.PartName?.startsWith('/')||!allowedPart(a.PartName.slice(1))||overrides.has(a.PartName)||!files.has(a.PartName.slice(1)))fail();overrides.set(a.PartName,a.ContentType)}}
 if(overrides.get('/xl/workbook.xml')!==workbookType||overrides.get('/xl/worksheets/sheet1.xml')!==worksheetType)fail();
 const expectedTypes={'/xl/workbook.xml':workbookType,'/xl/worksheets/sheet1.xml':worksheetType,'/xl/sharedStrings.xml':sstType,'/xl/styles.xml':'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml','/xl/theme/theme1.xml':'application/vnd.openxmlformats-officedocument.theme+xml','/xl/metadata.xml':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml','/docProps/core.xml':'application/vnd.openxmlformats-package.core-properties+xml','/docProps/app.xml':'application/vnd.openxmlformats-officedocument.extended-properties+xml'};
 for(const [path,type] of overrides)if((sheetNumber(path.slice(1))?worksheetType:expectedTypes[path])!==type)fail();
 for(const path of files.keys()){const type=sheetNumber(path)?worksheetType:expectedTypes['/'+path];if(type&&overrides.get('/'+path)!==type)fail();}
 const r=relations(files.get(required[1]),'',{[rel+'/officeDocument']:'xl/workbook.xml',[pkg+'/metadata/core-properties']:'docProps/core.xml',[rel+'/extended-properties']:'docProps/app.xml'});
 if(!r.has(rel+'/officeDocument')||[...r.values()].some(v=>!files.has(v.target)))fail();
 const w=nodes(files.get(required[2]));checkNodes(w,'workbook',main,['fileVersion','workbookPr','workbookProtection','bookViews','bookViews/workbookView','sheets','sheets/sheet','definedNames','calcPr']);
 const sheets=w.filter(n=>n.path==='workbook/sheets/sheet');if(!sheets.length||sheets.length>20||w.filter(n=>n.path==='workbook/sheets').length!==1)fail();
 const routes=relations(files.get(required[3]),'xl/',{[rel+'/sharedStrings']:'xl/sharedStrings.xml',[rel+'/styles']:'xl/styles.xml',[rel+'/theme']:'xl/theme/theme1.xml',[rel+'/sheetMetadata']:'xl/metadata.xml'},true);
 if([...routes.values()].some(v=>!files.has(v.target)))fail();
 const wsRoutes=[...routes.values()].filter(v=>v.type===rel+'/worksheet');
 if(wsRoutes.length!==sheets.length||[...files.keys()].filter(p=>sheetNumber(p)).length!==sheets.length)fail();
 const names=new Set(),ids=new Set(),paths=new Set(),descriptors=[];
 for(const {a} of sheets){
  if(!a.name||a.name.length>31||/[\\/:*?\[\]]/.test(a.name)||names.has(a.name.toLowerCase())||!/^([1-9][0-9]{0,9})$/.test(a.sheetId)||ids.has(a.sheetId)||a.state&&a.state!=='visible'||Object.keys(a).some(k=>!['name','sheetId','r:id','state','xmlns:r'].includes(k))||!(a['xmlns:r']===rel||w[0].a['xmlns:r']===rel))fail();
  const route=wsRoutes.find(v=>v.id===a['r:id']);if(!route||paths.has(route.target)||sheetNumber(route.target)>sheets.length)fail();
  names.add(a.name.toLowerCase());ids.add(a.sheetId);paths.add(route.target);descriptors.push({name:a.name,number:sheetNumber(route.target),path:route.target});
 }
 for(let i=1;i<=sheets.length;i++)if(!paths.has(sheetPath(i)))fail();
 const hasSST=files.has('xl/sharedStrings.xml');if(hasSST!==routes.has(rel+'/sharedStrings')||hasSST&&overrides.get('/xl/sharedStrings.xml')!==sstType)fail();
 let strings=[];
 if(hasSST){const x=withoutDecl(files.get('xl/sharedStrings.xml')),h=/^<sst((?:\s+[A-Za-z_][\w:.-]*="[^"<]*")*)>([\s\S]*)<\/sst>$/.exec(x);if(!h)fail();const a=attrs(h[1]);if(a.xmlns!==main||Object.keys(a).some(k=>!['xmlns','count','uniqueCount'].includes(k)))fail();
  const token=/<si><t(?: xml:space="preserve")?>([^<]*)<\/t><\/si>/gy;let p=0;while(p<h[2].length){token.lastIndex=p;const t=token.exec(h[2]);if(!t||strings.length>=250000)fail();const v=unescape(t[1]);if(v.length>32767)fail();strings.push(v);p=token.lastIndex}if(a.uniqueCount!==undefined&&Number(a.uniqueCount)!==strings.length)fail();
 }
 let total=0,styleLimit=null;
 const parsed=descriptors.map(descriptor=>{
 const worksheet=files.get(descriptor.path),m=/^([\s\S]*?)<sheetData>([\s\S]*?)<\/sheetData>([\s\S]*)$/.exec(worksheet);if(!m||/<extLst(?:[\s/>])/.test(m[2]))fail();
 if(/<c [^>]*\ss=/.test(m[2])&&styleLimit===null){if(!files.has('xl/styles.xml')||!routes.has(rel+'/styles'))fail();styleLimit=styleCount(files.get('xl/styles.xml'))}
 const header=nodes(m[1]+'<sheetData/>'+m[3]);checkNodes(header,'worksheet',main,['sheetPr','sheetPr/outlinePr','sheetPr/pageSetUpPr','dimension','sheetViews','sheetViews/sheetView','sheetViews/sheetView/selection','sheetFormatPr','sheetData','pageMargins','ignoredErrors','ignoredErrors/ignoredError']);
 const dims=header.filter(n=>n.path==='worksheet/dimension');if(dims.length!==1||header.filter(n=>n.path==='worksheet/sheetData').length!==1)fail();
 const dim=/^A1(?::([A-Z]{1,3})([1-9][0-9]{0,4}))?$/.exec(dims[0].a.ref||'');if(!dim)fail();
 const col=s=>[...s].reduce((v,c)=>v*26+c.charCodeAt(0)-64,0),n=dim[2]?Number(dim[2]):1,k=dim[1]?col(dim[1]):1;if(n>50000||k>512||n*k>250000)fail();
  total+=n*k;if(total>250000)fail();
  return {name:descriptor.name,number:descriptor.number,body:m[2],rows:n,cols:k,strings,hasSST,col,styleLimit:styleLimit??0};
 });
 return {sheets:parsed,hasSST};
}
// Separate anchored lexical walk validates all cells against the native
// output. Allow plain cached formulas and validated cell XF indices only;
// error cells, array/shared formulas, rich texts and merges still fall back.
export function verifyExternal(p,rows){
 if(rows.length!==p.rows||rows.some(r=>r.length!==p.cols))fail();
 const body=p.body,rt=/<row r="([1-9][0-9]{0,4})"(?: spans="([1-9][0-9]{0,2}):([1-9][0-9]{0,2})")?(?: xml:space="preserve")?>/gy,ct=/<c r="([A-Z]{1,3})([1-9][0-9]{0,4})"(?: s="(0|[1-9][0-9]{0,4})")?(?: t="(inlineStr|str|n|b|s)")?(?: xml:space="preserve")?>/gy,vt=/<v(?: xml:space="preserve")?>([^<]*)<\/v><\/c>/gy,it=/<is><t(?: xml:space="preserve")?>([^<]*)<\/t><\/is><\/c>/gy,ft=/<f>([^<]+)<\/f>/gy;
 let i=0,last=0,cells=0,formulas=0;
 const blank=(r,from,to)=>{for(let x=from;x<to;x++)if(rows[r][x]!==null)fail()};
 while(i<body.length){rt.lastIndex=i;const r=rt.exec(body);if(!r)fail();const y=Number(r[1]);if(y<=last||y>p.rows||r[2]&&(Number(r[2])>Number(r[3])||Number(r[3])>512))fail();for(let z=last;z<y-1;z++)blank(z,0,p.cols);let prev=0;i=rt.lastIndex;
  while(body.startsWith('<c ',i)){ct.lastIndex=i;const c=ct.exec(body);if(!c||Number(c[2])!==y)fail();const x=p.col(c[1]),kind=c[4]||'n';if(x<=prev||x>p.cols||c[3]!==undefined&&Number(c[3])>=p.styleLimit)fail();blank(y-1,prev,x-1);
   let pos=ct.lastIndex,cached=false;if(body.startsWith('<f',pos)){if(kind==='inlineStr'||kind==='s')fail();ft.lastIndex=pos;const f=ft.exec(body);if(!f||f[1].length>32768||!unescape(f[1]).trim())fail();pos=ft.lastIndex;cached=true;formulas++}
   const t=kind==='inlineStr'?it:vt;t.lastIndex=pos;const v=t.exec(body);if(!v||cached&&!v[1].length)fail();let expected;
   if(kind==='inlineStr'||kind==='str'){expected=unescape(v[1]);if(expected.length>32767)fail()}
   else if(kind==='b'){if(v[1]!=='0'&&v[1]!=='1')fail();expected=v[1]==='1'}
   else if(kind==='s'){if(!/^(0|[1-9][0-9]{0,5})$/.test(v[1])||Number(v[1])>=p.strings.length)fail();expected=p.strings[Number(v[1])]}
   else {if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v[1]))fail();expected=Number(v[1]);if(!Number.isFinite(expected)||Number.isInteger(expected)&&!Number.isSafeInteger(expected))fail()}
   if(rows[y-1][x-1]!==expected)fail();prev=x;i=t.lastIndex;cells++;
  }
  blank(y-1,prev,p.cols);if(!body.startsWith('</row>',i))fail();i+=6;last=y;
 }
 for(let z=last;z<p.rows;z++)blank(z,0,p.cols);
 return {rows:p.rows,cols:p.cols,cells,formulas};
}
