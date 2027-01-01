export const MAX_BYTES=8*1024*1024,MAX_PIXELS=4_000_000;
export const WASM_HASH='93b3d55c08bce9c4d994a4b5d8a2f1d9e98952c64f2565d3cebeef74df733781';
export function inspectJPEG(b){
 if(!(b instanceof Uint8Array)||b.length<4||b.length>MAX_BYTES)throw Error('JPEG: до 8 МиБ.');
 if(b[0]!==255||b[1]!==216)throw Error('Выберите JPEG.');
 let p=2,found=null,tagged=false;
 while(p<b.length){
  if(b[p++]!==255)throw Error('Повреждён заголовок JPEG.');
  while(b[p]===255)p++;
  const marker=b[p++];
  if(marker===218){if(!found)throw Error('Размер JPEG не найден.');return {...found,tagged};}
  if(marker===217)break;
  if(marker===1||marker>=208&&marker<=215)continue;
  const n=b[p]*256+b[p+1];
  if(!Number.isFinite(n)||n<2||p+n>b.length)throw Error('Повреждён JPEG.');
  if(marker===225||marker===226||marker===238)tagged=true;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){
   if(found||n<8||![192,194].includes(marker)||b[p+2]!==8||![1,3].includes(b[p+7]))throw Error('Тест поддерживает обычный 8-битный RGB/серый JPEG.');
   const height=b[p+3]*256+b[p+4],width=b[p+5]*256+b[p+6];
   if(!width||!height||width>8192||height>8192||width*height>MAX_PIXELS)throw Error('JPEG-тест: до 4 Мп.');
   found={width,height,progressive:marker===194};
  }
  p+=n;
 }
 throw Error('Размер JPEG не найден.');
}
export async function makeBloodJPEG(bytes){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==WASM_HASH)throw Error('Не совпадает контрольная сумма JPEG WASM.');
 const mod=await WebAssembly.compile(bytes);
 if(WebAssembly.Module.imports(mod).length)throw Error('Неожиданные импорты WASM.');
 const {exports:e}=await WebAssembly.instantiate(mod);e.__wasm_call_ctors?.();return e;
}
export function diff(a,b){
 if(a.length!==b.length||a.length%4)throw Error('Размеры растра не совпадают.');
 let sum=0,max=0,exact=0,over2=0,alpha=0;
 for(let i=0;i<a.length;i+=4){
  const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+1]-b[i+1]),bl=Math.abs(a[i+2]-b[i+2]),m=Math.max(r,g,bl);
  sum+=r+g+bl;max=Math.max(max,m);exact+=Number(m===0);over2+=Number(m>2);
  alpha+=Number(a[i+3]!==b[i+3]);
 }
 return {exact:100*exact/(a.length/4),over2:100*over2/(a.length/4),mean:sum/(a.length*3/4),max,alpha};
}
export function median(a){return [...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];}
export function bloodDecode(e,bytes,info=inspectJPEG(bytes)){
 const {width:w,height:h}=info,n=w*h*4;
 const p=e.blood_alloc(bytes.length,16)>>>0;
 if(!p)throw Error('Недостаточно памяти Blood.');
 let q=0;
 try{
  q=e.blood_alloc(n,16)>>>0;
  if(!q||q+n>e.memory.buffer.byteLength||p+bytes.length>e.memory.buffer.byteLength)throw Error('Недостаточно памяти Blood.');
  let t=performance.now();new Uint8Array(e.memory.buffer,p,bytes.length).set(bytes);const inMs=performance.now()-t;
  t=performance.now();const status=e.decode_jpeg(p,bytes.length,w,h,q,n);const decodeMs=performance.now()-t;
  if(status!==0)throw Error('Blood не смог декодировать JPEG ('+status+').');
  t=performance.now();const pixels=new Uint8Array(e.memory.buffer,q,n).slice();const outMs=performance.now()-t;
  return {pixels,decodeMs,copyMs:inMs+outMs};
 }finally{if(q)e.blood_free(q,n);e.blood_free(p,bytes.length);}
}
