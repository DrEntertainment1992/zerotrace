// Bounded PNG parser for high-depth edits and explicit SDR copy metadata.
// Original scanline samples never go through the 8-bit WASM decoder.
import {Unzlib,zlibSync} from './vendor/fflate/fflate.mjs';
import {standardSRGB} from './srgb-reference.js';
import {readPNGExif,densityChunkData} from './png-exif.mjs?v=0145';
const SIG=Uint8Array.of(137,80,78,71,13,10,26,10), enc=new TextEncoder(),MiB=1024**2;
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc(data){let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function join(parts){const n=parts.reduce((s,x)=>s+x.length,0);if(n>80*MiB)throw Error('PNG превышает допустимый размер');const a=new Uint8Array(n);let q=0;for(const x of parts){a.set(x,q);q+=x.length}return a}
export function chunk(type,data){const b=new Uint8Array(data.length+12),d=new DataView(b.buffer);d.setUint32(0,data.length);b.set(enc.encode(type),4);b.set(data,8);d.setUint32(data.length+8,crc(b.subarray(4,b.length-4)));return b}
export function parsePNG(b){if(!SIG.every((v,i)=>b[i]===v)||b.length>60*MiB)throw Error('Некорректный PNG');const d=new DataView(b.buffer,b.byteOffset,b.byteLength),list=[];let p=8,foundEnd=false;while(p+12<=b.length){const size=d.getUint32(p),end=p+12+size;if(end>b.length||list.length>=10000)throw Error('Повреждён PNG');const type=String.fromCharCode(...b.subarray(p+4,p+8)),data=b.subarray(p+8,p+8+size);if(crc(b.subarray(p+4,end-4))!==d.getUint32(end-4))throw Error('PNG: неверная CRC');list.push({type,data,raw:b.subarray(p,end)});p=end;if(type==='IEND'){foundEnd=true;break}}if(!foundEnd||list[0]?.type!=='IHDR'||list[0].data.length!==13)throw Error('Некорректная структура PNG');const h=list[0].data,v=new DataView(h.buffer,h.byteOffset,h.byteLength);if(h[10]||h[11]||h[12]>1)throw Error('Формат PNG не поддерживается');return {width:v.getUint32(0),height:v.getUint32(4),depth:h[8],color:h[9],interlace:h[12],list}}
function single(p,type){const c=p.list.filter(x=>x.type===type);if(c.length>1)throw Error('Повторяющийся '+type);return c[0]||null}
export function dpiOf(p){const c=single(p,'pHYs');if(!c)return null;if(c.data.length!==9)throw Error('Некорректный pHYs');const v=new DataView(c.data.buffer,c.data.byteOffset,c.data.byteLength);return c.data[8]===1?{x:v.getUint32(0)*.0254,y:v.getUint32(4)*.0254}:null}
function decompress(parts,cap,exact){let pos=0,ended=false;const out=new Uint8Array(cap);parts=parts.filter(x=>x.length);if(!parts.length)throw Error('PNG: пустой поток');const z=new Unzlib((data,final)=>{if(pos+data.length>cap)throw Error('Превышено допустимое число распакованных байтов PNG');out.set(data,pos);pos+=data.length;ended=final||ended});for(let i=0;i<parts.length;i++){const a=parts[i];for(let q=0;q<a.length;q+=4096)z.push(a.subarray(q,q+4096),i===parts.length-1&&q+4096>=a.length)}if(!ended||exact&&pos!==cap)throw Error('PNG: неверное число пикселей');return pos===cap?out:out.slice(0,pos)}
export function pngICC(p){const c=single(p,'iCCP');if(!c)return null;const zero=c.data.indexOf(0);if(zero<1||zero>79||c.data[zero+1]!==0)throw Error('Некорректный ICC PNG');return decompress([c.data.subarray(zero+2)],8*MiB,false)}
function channels(type){return ({0:1,2:3,4:2,6:4})[type]||0}
export function inspect16(p,mobile=false){
 if(p.depth!==16||p.interlace!==0||!channels(p.color)||!p.width||!p.height||p.width>8192||p.height>8192||p.width*p.height>(mobile?4000000:8000000))throw Error('16-битный PNG с такой структурой требует SDR-копии');
 if(p.list.some(x=>['acTL','fcTL','fdAT'].includes(x.type)))throw Error('Анимированный 16-битный PNG (APNG) пока не поддерживается');
 const exif=single(p,'eXIf'),phys=single(p,'pHYs'),trns=single(p,'tRNS');let dpi=dpiOf(p),derivedDensity=null,transparent=null;
 if(exif){const d=readPNGExif(exif.data).dpi;if(d){if(dpi&&(Math.abs(d.x-dpi.x)>.06||Math.abs(d.y-dpi.y)>.06))throw Error('PNG: конфликт DPI в EXIF и pHYs');if(!dpi){derivedDensity=densityChunkData(d);const v=new DataView(derivedDensity.buffer);dpi={x:v.getUint32(0)*.0254,y:v.getUint32(4)*.0254}}}}
 if(trns){const n=p.color===0?1:p.color===2?3:0;if(!n||trns.data.length!==n*2)throw Error('PNG: некорректная прозрачность tRNS');const v=new DataView(trns.data.buffer,trns.data.byteOffset,trns.data.byteLength);transparent=Array.from({length:n},(_,i)=>v.getUint16(i*2))}
 // W3C PNG 3, Table 1: cICP takes precedence over iCCP. Keep both
 // original chunks; for editing use only the highest-priority supported color encoding.
 const profile=pngICC(p),c=single(p,'cICP'),master=single(p,'mDCv'),light=single(p,'cLLi');let cicp=null;
 if(c){const [primaries,transfer,matrix,range]=c.data;if(c.data.length!==4||!([1,9,12].includes(primaries)&&[1,13,16,18].includes(transfer)&&matrix===0&&range===1)||![2,6].includes(p.color))throw Error('Неподдерживаемый cICP PNG: '+Array.from(c.data).join('/'));cicp={primaries,transfer};if(master&&master.data.length!==24||light&&light.data.length!==8)throw Error('Повреждены HDR-метаданные')}
 else if(master||light)throw Error('Не найдено цветовое пространство HDR');
 if(profile&&(p.color===0||p.color===4||String.fromCharCode(...profile.slice(16,20))!=='RGB '))throw Error('Цветовой профиль 16-битного PNG нельзя сохранить при цветном редактировании');const gamma=single(p,'gAMA'),chrom=single(p,'cHRM');
 if(!profile&&!cicp&&gamma&&(gamma.data.length!==4||Math.abs(new DataView(gamma.data.buffer,gamma.data.byteOffset,4).getUint32(0)-45455)>100))throw Error('Нестандартная гамма 16-битного PNG требует SDR-копии');
 if(!profile&&!cicp&&chrom){const v=new DataView(chrom.data.buffer,chrom.data.byteOffset,chrom.data.byteLength);if(chrom.data.length!==32||[31270,32900,64000,33000,30000,60000,15000,6000].some((n,i)=>Math.abs(v.getUint32(i*4)-n)>100))throw Error('Нестандартные основные цвета требуют SDR-копии')}
 return {profile,cicp,hdr:!!cicp&&[16,18].includes(cicp.transfer),dpi,derivedDensity,transparent};
}
const M1=2610/16384,M2=2523/32,C1=3424/4096,C2=2413/128,C3=2392/128,HA=.17883277,HB=.28466892,HC=.55991073;
const clip=x=>Math.max(0,Math.min(1,x));const sRGB=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
export function linearSample(x,t){x=clip(x);if(t===16){const q=x**(1/M2);return (Math.max(0,q-C1)/Math.max(1e-10,C2-C3*q))**(1/M1)}if(t===18)return x<=.5?x*x/3:(Math.exp((x-HC)/HA)+HB)/12;if(t===1)return x<.081?x/4.5:((x+.099)/1.099)**(1/.45);return sRGB(x)}
export function codedSample(x,t){x=clip(x);if(t===16){const q=x**M1;return ((C1+C2*q)/(1+C3*q))**M2}if(t===18)return x<=1/12?Math.sqrt(3*x):HA*Math.log(12*x-HB)+HC;if(t===1)return x<.018?4.5*x:1.099*x**.45-.099;return x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055}
const matrices={1:[[1,0,0],[0,1,0],[0,0,1]],9:[[.6274039,.329283,.0433131],[.0690973,.9195404,.0113623],[.0163914,.0880133,.8955953]],12:[[.82246197,.17753803,0],[.0331942,.9668058,0],[.01708263,.07239744,.91051993]]};
// BT.2408 graphics reference white: 203 cd/m2 for PQ; 75% signal HLG.
export function overlayLinear(rgb,cicp){const l=rgb.map(n=>sRGB(n/255)),factor=cicp.transfer===16?203/10000:cicp.transfer===18?linearSample(.75,18):1;return matrices[cicp.primaries].map(row=>clip(factor*row.reduce((s,n,i)=>s+n*l[i],0)))}
function paeth(a,b,c){const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c}
export function decodeRows(p){const ch=channels(p.color),bpp=ch*(p.depth/8),stride=p.width*bpp+1;if(!ch||![8,16].includes(p.depth)||p.interlace||!Number.isSafeInteger(stride*p.height)||stride*p.height>70*MiB)throw Error('Неподдерживаемая структура растра');const idat=p.list.filter(c=>c.type==='IDAT').map(c=>c.data);if(!idat.length)throw Error('Нет пикселей PNG');const raw=decompress(idat,stride*p.height,true);for(let y=0;y<p.height;y++){const start=y*stride,f=raw[start];if(f>4)throw Error('Неизвестный PNG-фильтр');for(let x=1;x<stride;x++){const i=start+x,a=x>bpp?raw[i-bpp]:0,b=y?raw[i-stride]:0,c=y&&x>bpp?raw[i-stride-bpp]:0;raw[i]=(raw[i]+(f===1?a:f===2?b:f===3?((a+b)>>1):f===4?paeth(a,b,c):0))&255}raw[start]=0}return {raw,stride,ch}}
export function make16(p,overlay,mobile=false){const {profile,dpi,cicp,hdr,derivedDensity,transparent}=inspect16(p,mobile),q=parsePNG(overlay);if(q.width!==p.width||q.height!==p.height||q.depth!==8||![2,6].includes(q.color))throw Error('Некорректный слой правок');const a=decodeRows(p),b=decodeRows(q),gray=p.color===0||p.color===4,sourceAlpha=p.color===4||p.color===6,alpha=sourceAlpha||!!transparent,outputCh=alpha?4:3,stride=1+p.width*outputCh*2;
 const dst=gray||transparent?new Uint8Array(stride*p.height):a.raw,ad=new DataView(a.raw.buffer,a.raw.byteOffset,a.raw.byteLength),dd=new DataView(dst.buffer,dst.byteOffset,dst.byteLength);
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
  const oi=y*a.stride+1+x*a.ch*2,di=y*stride+1+x*outputCh*2,mi=y*b.stride+1+x*b.ch,oa=b.ch===4?b.raw[mi+3]/255:1;
  if(!gray&&!transparent&&oa===0)continue;const sa=sourceAlpha?ad.getUint16(oi+(a.ch-1)*2)/65535:transparent&&transparent.every((v,i)=>ad.getUint16(oi+i*2)===v)?0:1,da=oa+sa*(1-oa);
  const linear=cicp&&oa?overlayLinear([b.raw[mi],b.raw[mi+1],b.raw[mi+2]],cicp):null;
  for(let k=0;k<3;k++){const old=ad.getUint16(oi+(gray?0:k)*2),top=b.raw[mi+k]*257;let result=old;if(oa){if(linear){const base=linearSample(old/65535,cicp.transfer),mixed=(linear[k]*oa+base*sa*(1-oa))/(da||1);result=Math.round(clip(codedSample(mixed,cicp.transfer))*65535)}else result=Math.round((top*oa+old*sa*(1-oa))/(da||1))}dd.setUint16(di+k*2,result)}if(alpha)dd.setUint16(di+6,Math.round(da*65535));
 }
 const header=p.list[0].data.slice();header[9]=alpha?6:2;// cLLi is content-dependent and no longer valid after editing; mDCv describes mastering display.
 const keep=new Set(['iCCP','sRGB','gAMA','cHRM','pHYs','cICP','mDCv']);const output=join([SIG,chunk('IHDR',header),...p.list.filter(c=>keep.has(c.type)&&!(derivedDensity&&c.type==='pHYs')).map(c=>c.raw),...(derivedDensity?[chunk('pHYs',derivedDensity)]:[]),chunk('IDAT',zlibSync(dst,{level:3})),chunk('IEND',new Uint8Array())]);if(output.length>60*MiB)throw Error('PNG превышает 60 МиБ');return {bytes:output,width:p.width,height:p.height,mime:'image/png',depth16:true,hdr,cicp:!!cicp,metadata:{sourceDpi:dpi,outputDpi:dpi,iccPresent:!!profile,iccPreserved:!!profile,sourceDepth:16}}
}
// A native sRGB Canvas copy is not the original HDR encoding. Retain the
// original PNG's physical density, when verified, and attach sRGB only to
// the actual sRGB samples. Never transfer an incompatible source ICC.
export function labelSDR(png,original=null){const p=parsePNG(png);if(p.depth!==8)throw Error('Браузер не создал SDR 8 бит');const profile=chunk('iCCP',join([enc.encode('sRGB'),Uint8Array.of(0,0),zlibSync(standardSRGB())])),physical=original?single(original,'pHYs'):null;
 return join([SIG,p.list[0].raw,profile,...(physical?[physical.raw]:[]),...p.list.slice(1).filter(c=>!['iCCP','sRGB','gAMA','cHRM','pHYs','cICP','mDCv','cLLi','sBIT','eXIf'].includes(c.type)).map(c=>c.raw)])}
// A PDF image stream can retain 16-bit samples; PNG embedding via pdf-lib's
// convenience embedPng would reduce them to 8. Use explicit PDF XObjects.
// A PNG cICP chunk has no portable equivalent in the core PDF imaging model.
// For an HDR source with an existing RGB ICC, embed exact 16-bit image samples
// using that original ICC as the page fallback and preserve the original color
// signalling in a sanitized PNG attachment. HDR display is viewer-dependent.
// https://pdfa.org/faq-on-hdr-in-pdf/
export async function export16PDF(png,mobile=false,{preserveHDR=false,remaining=60*MiB}={}){
 const p=parsePNG(png),{profile,dpi,cicp,hdr,derivedDensity,transparent}=inspect16(p,mobile);
 if(cicp&&!preserveHDR)throw Error('HDR/CICP PDF без изменения цветового пространства пока не поддерживается. Сохраните PNG.');
 if(cicp&&!profile&&!(cicp.primaries===1&&cicp.transfer===13))throw Error('PNG содержит cICP без исходного совместимого ICC; отображение цветов в PDF нельзя гарантировать. Сохраните PNG.');
 const {raw,stride,ch}=decodeRows(p),pixels=p.width*p.height,gray=p.color===0||p.color===4,hasAlpha=p.color===4||p.color===6,withAlpha=hasAlpha||!!transparent,color=new Uint8Array(pixels*6),alpha=withAlpha?new Uint8Array(pixels*2):null,src=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),cd=new DataView(color.buffer),ad=alpha?new DataView(alpha.buffer):null;
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
  const i=y*stride+1+x*ch*2,j=y*p.width+x;if(!gray)color.set(raw.subarray(i,i+6),j*6);else{const v=src.getUint16(i);for(let k=0;k<3;k++)cd.setUint16(j*6+k*2,v)}
  if(alpha)ad.setUint16(j*2,hasAlpha?src.getUint16(i+(ch-1)*2):transparent.every((v,k)=>src.getUint16(i+k*2)===v)?0:65535)
 }
 const {PDFDocument,PDFName,drawObject,concatTransformationMatrix,pushGraphicsState,popGraphicsState}=await import('./vendor/pdf-lib/pdf-lib.mjs');const doc=await PDFDocument.create({updateMetadata:false}),ctx=doc.context,n=s=>PDFName.of(s);
 let space=n('DeviceRGB'),pageProfile=profile;
 if(!pageProfile&&(single(p,'sRGB')||cicp?.primaries===1&&cicp?.transfer===13))pageProfile=standardSRGB();
 if(pageProfile){const ref=ctx.register(ctx.stream(zlibSync(pageProfile),{N:3,Alternate:'DeviceRGB',Filter:'FlateDecode'}));space=ctx.obj([n('ICCBased'),ref])}
 const params={Type:'XObject',Subtype:'Image',Width:p.width,Height:p.height,BitsPerComponent:16,ColorSpace:space,Filter:'FlateDecode'};
 if(alpha)params.SMask=ctx.register(ctx.stream(zlibSync(alpha,{level:3}),{Type:'XObject',Subtype:'Image',Width:p.width,Height:p.height,BitsPerComponent:16,ColorSpace:'DeviceGray',Filter:'FlateDecode'}));
 const ref=ctx.register(ctx.stream(zlibSync(color,{level:3}),params)),d=dpi||{x:96,y:96},w=p.width*72/d.x,h=p.height*72/d.y;if(!Number.isFinite(w)||!Number.isFinite(h)||w<.01||h<.01||w>14400||h>14400)throw Error('Физический размер PDF превышает предел');const page=doc.addPage([w,h]),name=page.node.newXObject('Photo16',ref);page.pushOperators(pushGraphicsState(),concatTransformationMatrix(w,0,0,h,0,0),drawObject(name),popGraphicsState());
 let archive=false;if(cicp){const keep=new Set(['iCCP','sRGB','gAMA','cHRM','pHYs','cICP','mDCv','cLLi','sBIT','tRNS','IDAT']);
  // No EXIF/text chunks, thumbnails, or other private metadata in the attachment.
  const sanitized=join([SIG,p.list[0].raw,...p.list.filter(t=>keep.has(t.type)&&t.type!=='IDAT'&&!(derivedDensity&&t.type==='pHYs')).map(t=>t.raw),...(derivedDensity?[chunk('pHYs',derivedDensity)]:[]),...p.list.filter(t=>t.type==='IDAT').map(t=>t.raw),chunk('IEND',new Uint8Array())]);
  await doc.attach(sanitized,'source-color16.png',{mimeType:'image/png',description:'16-bit source pixels and color encoding, private metadata removed'});archive=true
 }
 const bytes=await doc.save({useObjectStreams:true,addDefaultPage:false,updateFieldAppearances:false});if(bytes.length>Math.min(60*MiB,remaining))throw Error('PDF превышает допустимый размер');
 const note=archive?'16 бит без перекодирования. Исходный ICC и cICP сохранены (PNG во вложениях PDF). Страница использует ICC; отображение HDR зависит от программы просмотра.'+(dpi?'':' Исходный DPI отсутствовал; размер страницы рассчитан при 96 DPI.'):'16 бит без снижения точности. '+(profile?'Исходный ICC сохранён.':'Исходный ICC отсутствовал.')+(dpi?'':' Исходный DPI отсутствовал; размер страницы рассчитан при 96 DPI.');
 return {bytes,width:p.width,height:p.height,mime:'application/pdf',depth16:true,hdr:!!hdr,metadata:{sourceDpi:dpi,outputDpi:d,iccPresent:!!profile,iccPreserved:!!profile,profileBytes:profile?.length??0,sourceDepth:16,pdfHDRArchive:archive,note}}
}
