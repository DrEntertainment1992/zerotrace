export const MiB=1024**2;
export const MAX_FILE=30*MiB, MAX_RESULTS=100*MiB, MAX_FILES=10;
const INF=Number.POSITIVE_INFINITY;
const utf8=new TextDecoder('utf-8'),ascii=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n)),dv=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const positive=(w,h)=>{if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1)throw Error('Не удалось определить безопасные размеры изображения');return {width:w,height:h}};
export function detectBytes(b,name=''){
 if(/\.csv$/i.test(name))return 'CSV';if(/\.tsv$/i.test(name))return 'TSV';if(/\.json$/i.test(name))return 'JSON';if(/\.txt$/i.test(name))return 'TXT';if(/\.html?$/i.test(name))return 'HTML';
 const s=ascii(b,0,Math.min(14,b.length));
 if(b.length>=6&&ascii(b,0,5)==='%PDF-')return 'PDF';
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'JPEG';
 if([137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return 'PNG';
 if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'WebP';
 if(s.startsWith('RIFF')&&s.slice(8,12)==='WAVE')return 'WAV';
 if(s.startsWith('ID3')||b[0]===255&&(b[1]&224)===224&&(b[1]&6)!==0)return 'MP3';
 if(s.startsWith('OggS'))return 'OGG';
 if(b[0]===0x1a&&b[1]===0x45&&b[2]===0xdf&&b[3]===0xa3&&utf8.decode(b).includes('webm'))return 'WebM';
 if(/^GIF8[79]a/.test(s))return 'GIF';
 if(s.startsWith('BM'))return 'BMP';
 if(b[0]===0&&b[1]===0&&b[2]===1&&b[3]===0)return 'ICO';
 if((s.startsWith('II')&&b[2]===42&&b[3]===0)||(s.startsWith('MM')&&b[2]===0&&b[3]===42))return 'TIFF';
 if(b.length>=16&&ascii(b,4,4)==='ftyp'){
  const brands=[];for(let i=8;i+4<=Math.min(b.length,dv(b).getUint32(0));i+=4)if(i!==12)brands.push(ascii(b,i,4));
  if(brands.some(s=>['avif','avis'].includes(s)))return 'AVIF';
  if(brands.some(s=>['heic','heix','hevc','hevx','heis','hevm','hevs','mif1','msf1'].includes(s)))return 'HEIC';
  if(brands.some(s=>['M4A ','M4B '].includes(s)))return 'M4A';
  if(brands.some(s=>['isom','iso2','iso3','iso4','iso5','iso6','mp41','mp42','avc1','dash','M4V ','qt  '].includes(s)))return 'MP4';
  return 'ISO media';
 }
 if(b[0]===80&&b[1]===75&&((b[2]===3&&b[3]===4)||(b[2]===5&&b[3]===6))){if(/\.xlsx$/i.test(name))return 'XLSX';if(/\.docx$/i.test(name))return 'DOCX';if(/\.(pptx|xlsm|xlam|docm|ods)$/i.test(name))return 'Office (не поддерживается)';return 'ZIP';}
 const text=utf8.decode(b).replace(/^\uFEFF/,'').trimStart();
 if(/^<\?xml[\s\S]*?\?>\s*(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/i.test(text)||/^<svg(?:\s|>)/i.test(text))return 'SVG';
 return 'Неизвестный';
}
export async function inspectFile(file){
 if(file.size===0)throw Error('Пустой файл');
 if(file.size>MAX_FILE)throw Error('Файл больше 30 МБ');
 const b=new Uint8Array(await file.slice(0,Math.min(file.size,16384)).arrayBuffer());
 return detectBytes(b,file.name);
}
function jpegSize(b){
 let p=2;const d=dv(b);
 while(p+4<b.length){
  if(b[p++]!==255)throw Error('Повреждён заголовок JPEG');
  while(b[p]===255)p++;
  const marker=b[p++];if(marker===216||marker===217||marker===1||(marker>=208&&marker<=215))continue;
  if(p+2>b.length)break;const l=d.getUint16(p);
  if(l<2||p+l>b.length)break;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&l>=7)return {...positive(d.getUint16(p+5),d.getUint16(p+3)),bits:[b[p+2]]};
  if(marker===218)break;p+=l;
 }
 throw Error('Размер JPEG не найден в безопасном диапазоне заголовка.');
}
export function tiffInfo(b){
 const d=dv(b),le=ascii(b,0,2)==='II';
 if(b.length<8||d.getUint16(2,le)!==42)throw Error('Поддерживается обычный TIFF, не BigTIFF');
 let off=d.getUint32(4,le),seen=new Set(),pages=[];
 const int=(p,type)=>type===3?d.getUint16(p,le):d.getUint32(p,le);
 while(off){
  if(seen.has(off)||seen.size>=30||off+2>b.length)throw Error('Некорректная или слишком большая структура TIFF');
  seen.add(off);let n=d.getUint16(off,le),end=off+2+12*n;if(n>512||end+4>b.length)throw Error('Повреждён IFD TIFF');
  let fields={};for(let k=0;k<n;k++){let p=off+2+12*k,tag=d.getUint16(p,le),type=d.getUint16(p+2,le),count=d.getUint32(p+4,le);
   if([330,34665,34853,40965].includes(tag))throw Error('TIFF со вложенными каталогами пока не поддерживается.');
   const sizes=[0,1,1,2,4,8,1,1,2,4,8,4,8,4],stride=sizes[type];if(!stride||count>1000000)throw Error('Некорректные поля TIFF');let bytes=count*stride,pos=bytes<=4?p+8:d.getUint32(p+8,le);if(pos+bytes>b.length)throw Error('TIFF: поле за пределами файла');
   if([256,257,258,259,262,273,277,278,279,284,322,323,324,325].includes(tag)){
    if(type!==3&&type!==4||count>100000)throw Error('Неподдерживаемое поле TIFF');fields[tag]=Array.from({length:count},(_,i)=>int(pos+i*stride,type));
   }
  }
  if(fields[256]&&fields[257]){
   const {width,height}=positive(fields[256][0],fields[257][0]),bits=fields[258]||[1],samples=fields[277]?.[0]||bits.length;
   if(samples>4||bits.some(x=>![1,2,4,8,16].includes(x))||fields[284]?.[0]===2)throw Error('Этот TIFF имеет неподдерживаемый тип каналов');
   const offsets=fields[273]||fields[324],counts=fields[279]||fields[325];
   if(!offsets||!counts||offsets.length!==counts.length||offsets.some((o,i)=>o+counts[i]>b.length))throw Error('TIFF: повреждены массивы полос/тайлов');
   if(fields[322]&&(fields[322][0]>16384||fields[323]?.[0]>16384||fields[322][0]*(fields[323]?.[0]||0)>16000000))throw Error('Тайл TIFF превышает предел');
   pages.push({width,height,channels:samples,bits});
  }
  off=d.getUint32(end,le);
 }if(!pages.length)throw Error('В TIFF не найдено изображений');return {...pages[0],pages:pages.length,all:pages};
}
function isoSize(b){
 const d=dv(b),sizes=[],bits=[];
 // ispe is an ISO-BMFF image-spatial-extents property. Verify its
 // declared box length before reading dimensions; reject unknown bounds.
 for(let i=4;i+16<=b.length;i++){
  if(b[i]!==105||b[i+1]!==115||b[i+2]!==112||b[i+3]!==101)continue;
  const length=d.getUint32(i-4);if(length<20||i-4+length>b.length)continue;
  try{sizes.push(positive(d.getUint32(i+8),d.getUint32(i+12)))}catch{}
 }
 if(!sizes.length)throw Error('Безопасные размеры HEIF/AVIF не найдены');
 for(let i=4;i+9<=b.length;i++){if(b[i]!==112||b[i+1]!==105||b[i+2]!==120||b[i+3]!==105)continue;const l=d.getUint32(i-4),n=b[i+8];if(l>=13+n&&i-4+l<=b.length&&n>=1&&n<=4)for(let k=0;k<n;k++)bits.push(b[i+9+k]);}
 return {...sizes.reduce((a,b)=>a.width*a.height>b.width*b.height?a:b),bits};
}
export function imageInfo(b,type){
 const d=dv(b);
 if(type==='JPEG')return jpegSize(b);
 if(type==='PNG'){if(b.length<29||ascii(b,12,4)!=='IHDR')throw Error('Повреждён PNG');return {...positive(d.getUint32(16),d.getUint32(20)),bits:[b[24]]}}
 if(type==='GIF'){if(b.length<10)throw Error('Повреждён GIF');return positive(d.getUint16(6,true),d.getUint16(8,true))}
 if(type==='BMP'){
  if(b.length<26)throw Error('Повреждён BMP');const kind=d.getUint32(14,true);
  return kind===12?positive(d.getUint16(18,true),d.getUint16(20,true)):positive(d.getInt32(18,true),Math.abs(d.getInt32(22,true)));
 }
 if(type==='WebP'){
  let p=12;while(p+8<=b.length){let tag=ascii(b,p,4),l=d.getUint32(p+4,true),i=p+8;if(i+l>b.length)throw Error('Повреждён WebP');
   if(tag==='VP8X'&&l>=10)return positive(1+b[i+4]+256*b[i+5]+65536*b[i+6],1+b[i+7]+256*b[i+8]+65536*b[i+9]);
   if(tag==='VP8L'&&l>=5&&b[i]===47)return positive(1+(d.getUint32(i+1,true)&16383),1+((d.getUint32(i+1,true)>>>14)&16383));
   if(tag==='VP8 '&&l>=10)return positive(d.getUint16(i+6,true)&16383,d.getUint16(i+8,true)&16383);
   p=i+l+(l%2);
  }throw Error('Размер WebP неизвестен');
 }
 if(type==='ICO'){
  if(b.length<22)throw Error('Повреждён ICO');let count=d.getUint16(4,true);if(count<1||count>256||6+16*count>b.length)throw Error('Повреждён ICO');
  let icons=[];for(let i=0;i<count;i++){let p=6+16*i,len=d.getUint32(p+8,true),off=d.getUint32(p+12,true);if(off+len>b.length||len<1)throw Error('Повреждён ICO');icons.push({width:b[p]||256,height:b[p+1]||256})}
  return icons.reduce((a,b)=>a.width*a.height>b.width*b.height?a:b)
 }
 if(type==='TIFF')return tiffInfo(b);
 if(type==='AVIF'||type==='HEIC')return isoSize(b);
 throw Error('Неизвестный формат');
}
export function limits(){
 const mobile=!!(globalThis.navigator&&(navigator.maxTouchPoints>0&&/iPhone|iPad|Android|Macintosh/.test(navigator.userAgent)));
 return {mobile,maxPixels:mobile?16000000:40000000,maxSide:16384,budget:(mobile?160:384)*MiB};
}
export function planSize(info,options={},cfg=limits()){
 if(info.width>cfg.maxSide||info.height>cfg.maxSide||info.width*info.height>cfg.maxPixels)throw Error(`Размер ${info.width}×${info.height} превышает безопасный предел декодирования ${Math.round(cfg.maxPixels/1e6)} Мп`);
 const resize=Number(options.resize)||0,ratio=resize>0?Math.min(1,resize/Math.max(info.width,info.height)):1,w=Math.max(1,Math.floor(info.width*ratio)),h=Math.max(1,Math.floor(info.height*ratio));
 const memory=8*info.width*info.height+8*w*h+24*MiB;
 if(memory>cfg.budget)throw Error('Возможное потребление памяти выше безопасного лимита; уменьшите итоговый размер.');
 return {width:w,height:h,estimateBytes:memory};
}
export function icoFromPng(png,size){
 if(![32,64,128,256].includes(size))throw Error('Размер ICO не поддерживается');
 const header=new Uint8Array(22),d=dv(header);d.setUint16(2,1,true);d.setUint16(4,1,true);header[6]=header[7]=size===256?0:size;d.setUint16(10,1,true);d.setUint16(12,32,true);d.setUint32(14,png.size,true);d.setUint32(18,22,true);return new Blob([header,png],{type:'image/x-icon'});
}
