// One size limit for every device and every stage of local DWG decoding.
export const MAX_DWG_BYTES=10*1024**2;
export const MIN_DWG_BYTES=24;
export function isDwgSizeAllowed(size){
 return Number.isSafeInteger(size)&&size>=MIN_DWG_BYTES&&size<=MAX_DWG_BYTES;
}

// Expanded geometry budgets remain finite; the WASM heap and worker deadline are unchanged.
export const MAX_DWG_ENTITIES=200000;
export const MAX_DWG_OBJECTS=250000;
export const MAX_DWG_VERTICES=2000000;
export const MAX_DWG_VISITS=500000;
export const MAX_DWG_TEXT=20000;
const fmt=n=>n.toLocaleString('ru-RU');
export function validateNativeCounts(entities,objects){
 if(!Number.isSafeInteger(entities)||!Number.isSafeInteger(objects)||entities<0||objects<0)throw Error('Не удалось определить количество объектов DWG');
 if(entities>MAX_DWG_ENTITIES||objects>MAX_DWG_OBJECTS)throw Error('Слишком сложный DWG: '+fmt(entities)+' элементов из '+fmt(MAX_DWG_ENTITIES)+'; '+fmt(objects)+' объектов из '+fmt(MAX_DWG_OBJECTS)+'. Попробуйте разделить чертёж.');
}
