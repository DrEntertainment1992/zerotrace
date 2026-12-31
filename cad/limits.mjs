// One size limit for every device and every stage of local DWG decoding.
export const MAX_DWG_BYTES=10*1024**2;
export const MIN_DWG_BYTES=24;
export function isDwgSizeAllowed(size){
 return Number.isSafeInteger(size)&&size>=MIN_DWG_BYTES&&size<=MAX_DWG_BYTES;
}
