// SPDX-License-Identifier: GPL-3.0-only
import {createModule,LibreDwg} from './vendor/libredwg-web.mjs';
import {geometry} from './geometry.mjs?v=01213';
import {collectLayouts} from './layouts.mjs?v=01213';
import {shouldInstance} from './instances.mjs?v=01211';
const HEADER=/^AC10(?:09|12|14|15|18|21|24|27|32)$/;
import {isDwgSizeAllowed,validateNativeCounts} from './limits.mjs?v=01212';
export function validateInput(bytes){
 if(!(bytes instanceof Uint8Array)||!isDwgSizeAllowed(bytes.length))throw Error('Размер файла должен быть до 10 МиБ');
 const version=String.fromCharCode(...bytes.slice(0,6));
 if(!HEADER.test(version))throw Error('Файл не является поддерживаемым DWG (R11–2018+)');
 return version;
}
export async function decode(bytes,wasm){
 const version=validateInput(bytes);
 const module=await createModule({wasmBinary:wasm,print:()=>{},printErr:()=>{}});
 // The exported module is filesystem-memory-only. Filename is constant.
 const lib=LibreDwg.createByWasmInstance(module);let r;
 module.FS.writeFile('input.dwg',bytes);
 try{r=module.dwg_read_file('input.dwg')}finally{module.FS.unlink('input.dwg')}
 if(!r?.data)throw Error('DWG не удалось прочитать');
 // Severe parse/memory/CRC failures are not displayed as a successful drawing.
 if(r.error&~(2|4)){throw Error('DWG повреждён или не поддерживается (код '+r.error+')')}
 const n=module.dwg_get_num_entities(r.data),objects=module.dwg_get_num_objects(r.data);
 let db;
 try{validateNativeCounts(n,objects);db=lib.convert(r.data)}finally{lib.dwg_free(r.data)}
 const data=geometry(db,{instanced:shouldInstance(db)});
 const layouts=collectLayouts(db,data);
 return {...data,layouts,version,decodeWarning:r.error||0,nativeEntities:n,nativeObjects:objects};
}
