import {detectBytes} from './formats.js';
import {probe,duration,fps} from './media-core.js?v=016';
import {validateTimeline,VIDEO_MAX_FILES,VIDEO_MAX_BYTES,outputSize} from './video-timeline.mjs?v=0161';
const MiB=1024**2,sec=ms=>(ms/1000).toFixed(3);
export async function exportVideo(core,{inputs,clips,mobile=false,width,height},progress=()=>{}){
 if(!Array.isArray(inputs)||!inputs.length||inputs.length>VIDEO_MAX_FILES)throw Error('До четырёх видео.');
 if(inputs.reduce((n,b)=>n+b.byteLength,0)>VIDEO_MAX_BYTES)throw Error('Исходные видео суммарно больше 30 МиБ.');
 const size=outputSize(width,height);if(size.width!==width||size.height!==height)throw Error('Некорректное разрешение экспорта.');
 const sources=[],paths=[],output='edit.mp4',max=60*MiB;
 try{
  for(const [i,input] of inputs.entries()){
   const b=new Uint8Array(input),type=detectBytes(b.subarray(0,16384));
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
  const args=['-v','error','-xerror','-max_alloc','67108864','-filter_complex_threads','1'];
  for(const s of sources)args.push('-threads','1','-protocol_whitelist','file','-f',s.format,'-i',s.path);
  const filter=[];
  for(const [i,c] of clips.entries()){
   const d=sec(c.end-c.start);
   filter.push('['+c.source+':v:0]trim=start='+sec(c.start)+':end='+sec(c.end)+',setpts=PTS-STARTPTS,scale='+width+':'+height+':force_original_aspect_ratio=decrease:force_divisible_by=2,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v'+i+']');
   filter.push((sources[c.source].audio&&!c.mute?'['+c.source+':a:0]atrim=start='+sec(c.start)+':end='+sec(c.end)+',asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad,atrim=duration='+d:'anullsrc=r=48000:cl=stereo,atrim=duration='+d)+'[a'+i+']');
  }
  filter.push(clips.map((_,i)=>'[v'+i+'][a'+i+']').join('')+'concat=n='+clips.length+':v=1:a=1[v][a]');
  args.push('-filter_complex',filter.join(';'),'-map','[v]','-map','[a]','-map_metadata','-1','-map_chapters','-1','-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-threads','1','-movflags','+faststart','-fs',String(max),output);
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
