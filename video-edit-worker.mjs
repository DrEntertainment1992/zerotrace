import {gunzipSync} from './vendor/fflate/fflate.mjs';
import createFFmpegCore from './vendor/ffmpeg/ffmpeg-core.mjs';
import {exportVideo} from './video-export.mjs?v=0163';
import {VIDEO_MAX_FILES,VIDEO_MAX_BYTES} from './video-timeline.mjs?v=0163';
const parts=[4194304,4194304,3809839],packedLength=12198447,rawLength=34716119;
const packedHash='e7599c76f57f8f000cc8666a9e930f22f49b27fd458017e2a913eb37e13705a5',rawHash='835a6df221f059011db44c2d3a77bdfc3028518e505e9deb05c380ccc6fd5996';
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
const progress=message=>self.postMessage({progress:message});
async function load(){
 progress('Загрузка локального кодека (~12 МБ, один раз из кеша сайта)');
 const packed=new Uint8Array(packedLength);let offset=0;
 for(let i=0;i<parts.length;i++){const res=await fetch(new URL('./vendor/ffmpeg/core.wasm.gz.part'+i,import.meta.url),{credentials:'same-origin'});if(!res.ok)throw Error('Не удалось загрузить локальный кодек');const b=new Uint8Array(await res.arrayBuffer());if(b.length!==parts[i])throw Error('Неверный размер кодека');packed.set(b,offset);offset+=b.length}
 if(await hash(packed)!==packedHash)throw Error('Проверка целостности кодека не пройдена');
 const raw=gunzipSync(packed);if(raw.length!==rawLength||await hash(raw)!==rawHash)throw Error('Проверка WASM не пройдена');
 const url=URL.createObjectURL(new Blob([raw],{type:'application/wasm'}));
 try{return await createFFmpegCore({mainScriptUrlOrBlob:import.meta.url+'#'+btoa(JSON.stringify({wasmURL:url}))})}finally{URL.revokeObjectURL(url)}
}
self.onmessage=async({data})=>{try{
 const {files,clips,mobile,width,height,soundFile,soundTrack}=data;
 if(!Array.isArray(files)||files.length<1||files.length>VIDEO_MAX_FILES||files.reduce((n,f)=>n+f.size,soundFile?.size||0)>VIDEO_MAX_BYTES)throw Error('До 4 исходных видео и одной звуковой дорожки суммарно 60 МиБ.');
 const core=await load();
 const result=await exportVideo(core,{inputs:files,clips,mobile,width,height,soundInput:soundFile,soundTrack},progress);self.postMessage({result},[result.bytes.buffer])
 }catch(e){self.postMessage({error:e.message||String(e)})}};
