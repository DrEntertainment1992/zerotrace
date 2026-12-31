import {SOUND_MAX_MS,SOUND_TYPES,audioWindow,volumeGain,byteLength,mediaBytes} from './video-audio.mjs?v=0163';
import {detectBytes} from './formats.js';
import {probe,duration,fps} from './media-core.js?v=016';
import {validateTimeline,VIDEO_MAX_FILES,VIDEO_MAX_BYTES,outputSize} from './video-timeline.mjs?v=0163';
const MiB=1024**2,sec=ms=>(ms/1000).toFixed(3);
export async function exportVideo(core,{inputs,clips,mobile=false,width,height,soundInput=null,soundTrack=null},progress=()=>{}){
 if(!Array.isArray(inputs)||!inputs.length||inputs.length>VIDEO_MAX_FILES)throw Error('До четырёх видео.');
 if(inputs.reduce((n,b)=>n+byteLength(b),byteLength(soundInput))>VIDEO_MAX_BYTES)throw Error('Исходные видео и аудио суммарно больше 60 МиБ.');
 const size=outputSize(width,height);if(size.width!==width||size.height!==height)throw Error('Некорректное разрешение экспорта.');
 const sources=[],paths=[],output='edit.mp4',max=60*MiB;
 try{
  for(const [i,input] of inputs.entries()){
   const b=await mediaBytes(input),type=detectBytes(b.subarray(0,16384));
   if(!['MP4','WebM'].includes(type))throw Error('Поддерживаются MP4/MOV и WebM.');
   const format=type==='MP4'?'mov':'matroska',path='clip'+i+(type==='MP4'?'.mp4':'.webm');paths.push(path);core.FS.writeFile(path,b);
   progress('Проверяем видео '+(i+1)+' / '+inputs.length);
   const p=await probe(core,path,format),v=p.streams.find(x=>x.codec_type==='video'),a=p.streams.find(x=>x.codec_type==='audio'),d=duration(p);
   if(!v||!Number.isFinite(d)||d<=0||d>60.05||!v.width||!v.height||v.width*v.height>1920*1080||Math.max(v.width,v.height)>1920||fps(v)>60.01||Number(v.nb_frames)>3600)throw Error('Исходник: до 60 секунд, 1080p и 60 FPS.');
   if(/smpte2084|arib-std-b67/.test(v.color_transfer||'')||/bt2020/.test(v.color_primaries||'')||/p10|p12|p16/.test(v.pix_fmt||''))throw Error('HDR/10-битный исходник пока не поддерживается без изменения цвета.');
   if(a&&(a.channels>2||Number(a.sample_rate)>96000))throw Error('Звук: до двух каналов, до 96 кГц.');
   sources.push({path,format,duration:Math.round(d*1000),audio:!!a});
  }
  const total=validateTimeline(clips,sources.map(s=>s.duration),mobile);
  let sound=null;
  if(soundInput){
   const b=await mediaBytes(soundInput),type=detectBytes(b.subarray(0,16384)),format=SOUND_TYPES[type];
   if(!format)throw Error('Звуковая дорожка: MP3, WAV, M4A или OGG.');
   const path='sound.'+type.toLowerCase();paths.push(path);core.FS.writeFile(path,b);
   const p=await probe(core,path,format),a=p.streams.find(x=>x.codec_type==='audio'),d=duration(p);
   if(!a||!Number.isFinite(d)||d<=0||d*1000>SOUND_MAX_MS+50||a.channels>2||Number(a.sample_rate)>96000)throw Error('Аудио: до 180 секунд, 2 каналов и 96 кГц.');
   sound={...audioWindow(soundTrack,Math.round(d*1000),total),path,format}
  }
  const args=['-v','error','-xerror','-max_alloc','67108864','-filter_complex_threads','1'];
  for(const s of sources)args.push('-threads','1','-protocol_whitelist','file','-f',s.format,'-i',s.path);
  if(sound?.active)args.push('-threads','1','-protocol_whitelist','file','-f',sound.format,'-i',sound.path);
  const filter=[];
  for(const [i,c] of clips.entries()){
   const d=sec(c.end-c.start),gain=volumeGain(c.volume??100);
   filter.push('['+c.source+':v:0]trim=start='+sec(c.start)+':end='+sec(c.end)+',setpts=PTS-STARTPTS,scale='+width+':'+height+':force_original_aspect_ratio=decrease:force_divisible_by=2,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v'+i+']');
   filter.push((sources[c.source].audio&&!c.mute&&gain>0?'['+c.source+':a:0]atrim=start='+sec(c.start)+':end='+sec(c.end)+',asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume='+gain+',apad,atrim=duration='+d:'anullsrc=r=48000:cl=stereo,atrim=duration='+d)+'[a'+i+']');
  }
  filter.push(clips.map((_,i)=>'[v'+i+'][a'+i+']').join('')+'concat=n='+clips.length+':v=1:a=1[v][a]');
  if(sound?.active){
   filter.push('['+sources.length+':a:0]atrim=start='+sec(sound.start)+':end='+sec(sound.end)+',asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume='+sound.gain+',adelay='+sound.offset+':all=1,apad,atrim=duration='+sec(total)+'[bed]');
   filter.push('[a][bed]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=0[aout]');
  }
  args.push('-filter_complex',filter.join(';'),'-map','[v]','-map',sound?.active?'[aout]':'[a]','-map_metadata','-1','-map_chapters','-1','-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-threads','1','-movflags','+faststart','-fs',String(max),output);
  let stderr='';core.setLogger(e=>{if(e.type==='stderr'&&stderr.length<1800)stderr+=e.message+'\n'});let last=-1;
  core.setProgress(e=>{const p=Math.min(99,Math.max(0,Math.round((e.time||0)/1000/total*100)));if(p>=last+5){last=p;progress('Монтаж '+p+'%')}});
  core.reset();core.setTimeout(90000);progress('Собираем MP4…');
  if(await core.exec(...args)!==0)throw Error('Не удалось собрать видео: '+stderr.slice(0,220));
  const n=core.FS.stat(output).size;if(n<=0||n>=max)throw Error('Результат пуст или превышает 60 МиБ.');
  const p=await probe(core,output,'mov'),d=duration(p),v=p.streams.find(x=>x.codec_type==='video');
  if(!v||v.width!==width||v.height!==height||!p.streams.some(x=>x.codec_type==='audio')||Math.abs(d-total/1000)>Math.max(.15,clips.length*.05))throw Error('Проверка результата монтажа не пройдена.');
  return {bytes:core.FS.readFile(output).slice(),duration:d,width,height};
 }finally{for(const path of [...paths,output])try{core.FS.unlink(path)}catch{}}
}
