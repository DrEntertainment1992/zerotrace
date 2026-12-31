const MiB=1024**2;
const formats={MP3:'mp3',WAV:'wav',OGG:'ogg',MP4:'mov',M4A:'mov',WebM:'matroska',GIF:'gif'};
const ext={MP3:'mp3',WAV:'wav',OGG:'ogg',MP4:'mp4',WebM:'webm',GIF:'gif'};
const mime={MP3:'audio/mpeg',WAV:'audio/wav',OGG:'audio/ogg',MP4:'video/mp4',WebM:'video/webm',GIF:'image/gif'};
const audioTypes=new Set(['MP3','WAV','OGG']);
const probeFields='format=duration:stream=index,codec_type,width,height,duration,codec_name,pix_fmt,channels,sample_rate,avg_frame_rate,nb_frames,color_space,color_transfer,color_primaries';
const num=x=>Number(x)||0;
export function duration(p){return Math.max(0,num(p.format?.duration),...(p.streams||[]).map(s=>num(s.duration)))}
export function fps(s){const [n,d]=(s.avg_frame_rate||'0/0').split('/').map(Number);return d?n/d:0}
export async function probe(core,file,format){
 const stdout=[];let stderr='';
 core.setLogger(e=>{if(e.type==='stdout')stdout.push(e.message);else if(stderr.length<1200)stderr+=e.message+'\n'});
 core.reset();core.setTimeout(15000);
 const code=await core.ffprobe('-v','error','-protocol_whitelist','file','-f',format,'-show_entries',probeFields,'-of','json',file);
 if(code!==0)throw Error('Не удалось прочитать медиаконтейнер: '+stderr.slice(0,200));
 try{return JSON.parse(stdout.join('\n'))}catch{throw Error('Не удалось проверить параметры медиа')}
}
export async function transcodeMedia(core,{input,type,target,name,remaining=100*MiB,mobile=false},progress=()=>{}){
 if(!formats[type]||!ext[target])throw Error('Неподдерживаемая пара аудио/видео');
 const b=new Uint8Array(input);if(b.length>30*MiB)throw Error('Медиафайл больше 30 МБ');
 const inputPath='input.'+(ext[type]||'m4a'),outputPath='output.'+ext[target];
 core.FS.writeFile(inputPath,b);progress('Проверка медиафайла');
 try{
  const p=await probe(core,inputPath,formats[type]),seconds=duration(p),v=p.streams.find(x=>x.codec_type==='video'),a=p.streams.find(x=>x.codec_type==='audio'),audio=audioTypes.has(target);
  if(!Number.isFinite(seconds)||seconds<=0)throw Error('Длительность не определена; файл отклонён');
  const limit=target==='GIF'?10:audio?180:mobile?30:60;
  if(seconds>limit+.01)throw Error('Для выбранного формата допустимо до '+limit+' с. Файл не обрезается автоматически.');
  if(audio&&!a)throw Error('В источнике нет звуковой дорожки');if(!audio&&!v)throw Error('В источнике нет видеодорожки');
  if(a&&(a.channels>2||num(a.sample_rate)>96000))throw Error('Поддерживается до двух аудиоканалов, до 96 кГц');
  if(v&&(!v.width||!v.height||v.width*v.height>1920*1080||Math.max(v.width,v.height)>1920||fps(v)>60.01||num(v.nb_frames)>3600))throw Error('Видео выше 1080p / 60 FPS не поддерживается в пилоте');
  if(v&&!audio&&(/smpte2084|arib-std-b67/.test(v.color_transfer||'')||/bt2020/.test(v.color_primaries||'')||/p10|p12|p16/.test(v.pix_fmt||'')))throw Error('HDR/10-битное видео отклонено во избежание неявного преобразования цвета');
  const maxBytes=Math.min(remaining,60*MiB);if(maxBytes<1024)throw Error('Недостаточно места для результата');
  if(target==='WAV'&&seconds*num(a.sample_rate)*a.channels*2>maxBytes-1024)throw Error('Распакованный WAV превысит лимит результата');
  let args=['-v','error','-xerror','-max_alloc','67108864','-threads','1','-filter_threads','1','-protocol_whitelist','file','-f',formats[type],'-i',inputPath,'-map_metadata','-1','-map_chapters','-1','-sn','-dn'];
  if(audio){args.push('-map','0:a:0','-vn');
   if(target==='MP3')args.push('-c:a','libmp3lame','-b:a','192k');else if(target==='OGG')args.push('-c:a','libvorbis','-q:a','5');else args.push('-c:a','pcm_s16le');
  }else{
   args.push('-map','0:v:0');if(target==='GIF')args.push('-an','-vf',"fps=12,scale='min(640,iw)':-1:flags=lanczos",'-loop','0');
   else{
    args.push('-map','0:a:0?','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2');
    if(target==='MP4')args.push('-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart');
    else args.push('-c:v','libvpx','-deadline','realtime','-cpu-used','6','-crf','26','-b:v','1M','-pix_fmt','yuv420p','-c:a','libopus','-b:a','128k');
    if(v.color_primaries&&v.color_primaries!=='unknown')args.push('-color_primaries',v.color_primaries);
    if(v.color_transfer&&v.color_transfer!=='unknown')args.push('-color_trc',v.color_transfer);
    if(v.color_space&&v.color_space!=='unknown')args.push('-colorspace',v.color_space);
   }
  }
  args.push('-threads','1','-fs',String(maxBytes),outputPath);
  let stderr='';core.setLogger(e=>{if(e.type==='stderr'&&stderr.length<1200)stderr+=e.message+'\n'});
  let last=-1;core.setProgress(e=>{const n=Math.min(99,Math.max(0,Math.round((e.progress||0)*100)));if(n>=last+5){last=n;progress('Кодирование '+n+'%')}});
  core.reset();core.setTimeout(75000);progress('Кодирование');
  const result=await core.exec(...args);if(result!==0)throw Error('Кодек не завершил преобразование: '+stderr.slice(0,200));
  const size=core.FS.stat(outputPath).size;if(size<=0||size>=maxBytes)throw Error('Результат превысил лимит или пуст');
  const out=await probe(core,outputPath,target==='MP4'?'mov':formats[target]),outDuration=duration(out),outStream=out.streams.find(s=>s.codec_type===(audio?'audio':'video'));
  if(!outStream||!Number.isFinite(outDuration)||Math.abs(seconds-outDuration)>Math.max(.35,seconds*.025))throw Error('Проверка длительности не прошла; возможна неполная запись');
  if(!audio&&target!=='GIF'&&a&&!out.streams.some(x=>x.codec_type==='audio'))throw Error('Звуковая дорожка потеряна');
  const bytes=core.FS.readFile(outputPath).slice();
  const base=(name.replace(/\.[^.]+$/,'')||'media').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);
  const note=(audio?'Аудио: '+outStream.codec_name+', '+outStream.sample_rate+' Гц, '+outStream.channels+' кан.': 'Видео: '+outStream.width+'×'+outStream.height+' · '+outStream.codec_name)+(target==='GIF'?' · до 640 px, 12 кадров/с, без звука':target==='WAV'?' · PCM 16 бит':' · перекодирование с потерями')+'. Только первая подходящая дорожка; служебные метаданные не переносятся.';
  return [{name:base+'.'+ext[target],bytes,mime:mime[target],metadata:{kind:'media',duration:outDuration,note}}];
 }finally{for(const path of [inputPath,outputPath])try{core.FS.unlink(path)}catch{}}
}
