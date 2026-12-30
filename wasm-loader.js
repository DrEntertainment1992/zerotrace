const PARTS=['magick.wasm.part0','magick.wasm.part1'];
const SHA='c4a8388424d5cd4989918ac953bb977d6c7ddccc1a76ad2a95fe3eeda86c0157';
export async function loadWasm(){
 const [a,b]=await Promise.all(PARTS.map(async f=>{const r=await fetch(new URL('./vendor/magick/'+f,import.meta.url),{credentials:'omit',cache:'force-cache'});if(!r.ok)throw Error('Не удалось загрузить локальный модуль');return new Uint8Array(await r.arrayBuffer())}));
 if(a.length+b.length!==15647232)throw Error('Неполный локальный WASM-модуль');
 const data=new Uint8Array(a.length+b.length);data.set(a);data.set(b,a.length);
 if(!globalThis.crypto?.subtle)throw Error('Конвертер требует HTTPS или localhost для проверки целостности');
 const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hex!==SHA)throw Error('Проверка целостности кодека не пройдена');
 return data;
}
