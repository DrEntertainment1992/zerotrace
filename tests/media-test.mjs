import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {transcodeMedia} from '../media-core.js';
import {detectBytes} from '../formats.js';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'zt-ffmpeg-'));
const root=new URL('../vendor/ffmpeg/',import.meta.url);
const gz=Buffer.concat(await Promise.all([0,1,2].map(n=>fs.readFile(new URL('core.wasm.gz.part'+n,root)))));
await fs.writeFile(path.join(dir,'ffmpeg-core.wasm'),gunzipSync(gz));await fs.copyFile(new URL('ffmpeg-core.mjs',root),path.join(dir,'ffmpeg-core.mjs'));
const {default:create}=await import(pathToFileURL(path.join(dir,'ffmpeg-core.mjs')));
const wave=await fs.readFile(new URL('fixtures/media-test.wav',import.meta.url)),video=await fs.readFile(new URL('fixtures/media-test.mp4',import.meta.url));
test('WAV → MP3/OGG and MP3/OGG → WAV',async()=>{const c=await create();for(const t of ['MP3','OGG']){const [r]=await transcodeMedia(c,{input:wave,type:'WAV',target:t,name:'sample.wav'});assert.equal(detectBytes(r.bytes,r.name),t);const [w]=await transcodeMedia(c,{input:r.bytes,type:t,target:'WAV',name:r.name});assert.equal(detectBytes(w.bytes,w.name),'WAV');assert.ok(Math.abs(w.metadata.duration-1)<.15)}});
test('MP4 → WebM → MP4, audio, GIF',async()=>{const c=await create();const [webm]=await transcodeMedia(c,{input:video,type:'MP4',target:'WebM',name:'sample.mp4'});assert.equal(detectBytes(webm.bytes,webm.name),'WebM');const [mp4]=await transcodeMedia(c,{input:webm.bytes,type:'WebM',target:'MP4',name:webm.name});assert.equal(detectBytes(mp4.bytes,mp4.name),'MP4');for(const t of ['WAV','GIF']){const [r]=await transcodeMedia(c,{input:video,type:'MP4',target:t,name:'sample.mp4'});assert.equal(detectBytes(r.bytes,r.name),t);assert.ok(Math.abs(r.metadata.duration-1)<.15)}});
test('invalid input and result budget rejected',async()=>{const c=await create();await assert.rejects(transcodeMedia(c,{input:Uint8Array.of(0,1,2),type:'WAV',target:'MP3',name:'bad.wav'}),/контейнер/);await assert.rejects(transcodeMedia(c,{input:wave,type:'WAV',target:'MP3',name:'a.wav',remaining:1}),/места/)});
process.on('exit',()=>{});test.after(async()=>fs.rm(dir,{recursive:true,force:true}));

import {exportVideo} from '../video-export.mjs';
import {splitClip,trimClip,locateClip,validateTimeline,outputSize,fitPreview} from '../video-timeline.mjs';
test('video timeline split, move, trim, duration and guards',()=>{
 const clips=[{source:0,start:0,end:1000}];const split=splitClip(clips,400);assert.deepEqual(split.map(c=>[c.start,c.end]),[[0,400],[400,1000]]);
 assert.equal(locateClip(split,450).sourceTime,450);
 const cut=trimClip(split,1,500,950,1000);assert.equal(validateTimeline(cut,[1000],true),850);
 assert.equal(splitClip(clips,10),null);assert.throws(()=>validateTimeline([{source:0,start:0,end:3000}],[1000],true));
 assert.deepEqual(outputSize(1080,1920,720),{width:720,height:1280});
});
test('local MP4 editing exports reordered cut fragments, including muted sound',async()=>{
 const c=await create(),r=await exportVideo(c,{inputs:[video],clips:[{source:0,start:500,end:1000,mute:true},{source:0,start:0,end:300}],width:128,height:96,mobile:true});
 assert.equal(detectBytes(r.bytes),'MP4');assert.ok(Math.abs(r.duration-.8)<.15);assert.equal(r.width,128);
});
test('video editor accepts two sources and adds silence to a soundless clip',async()=>{
 const c=await create();c.FS.writeFile('src.mp4',video);
 c.reset();assert.equal(await c.exec('-v','error','-i','src.mp4','-an','-c:v','copy','silent.mp4'),0);
 const silent=c.FS.readFile('silent.mp4').slice();c.FS.unlink('src.mp4');c.FS.unlink('silent.mp4');
 const r=await exportVideo(c,{inputs:[video,silent],clips:[{source:1,start:0,end:450},{source:0,start:400,end:900}],width:128,height:96,mobile:true});
 assert.equal(detectBytes(r.bytes),'MP4');assert.ok(Math.abs(r.duration-.95)<.15)
});
test('Full HD resolution keeps both orientations and never enlarges a smaller source',()=>{
 assert.deepEqual(outputSize(1920,1080),{width:1920,height:1080});assert.deepEqual(outputSize(1080,1920),{width:1080,height:1920});
 assert.deepEqual(outputSize(1280,720),{width:1280,height:720});
 assert.deepEqual(outputSize(1920,1080,720),{width:1280,height:720});assert.throws(()=>outputSize(1920,1080,2160))
});
test('real WASM Full HD portrait and landscape exports retain native output dimensions',async()=>{
 const c=await create();c.FS.writeFile('small.mp4',video);
 for(const [width,height] of [[1920,1080],[1080,1920]]){
  c.reset();assert.equal(await c.exec('-v','error','-i','small.mp4','-vf','scale='+width+':'+height,'-t','0.5','-c:v','libx264','-preset','ultrafast','-an','large.mp4'),0);
  const large=c.FS.readFile('large.mp4').slice();c.FS.unlink('large.mp4');
  const r=await exportVideo(c,{inputs:[large],clips:[{source:0,start:0,end:400}],width,height,mobile:true});
  assert.equal(detectBytes(r.bytes),'MP4');assert.equal(r.width,width);assert.equal(r.height,height);assert.ok(Math.abs(r.duration-.4)<.15)
 }
 c.FS.unlink('small.mp4');
});
test('preview fits portrait and landscape in a phone viewport without cropping',()=>{
 const portrait=fitPreview(1080,1920,360,195),landscape=fitPreview(1920,1080,360,195);
 assert.equal(portrait.height,195);assert.ok(Math.abs(portrait.width/portrait.height-9/16)<1e-10);
 assert.ok(landscape.width<=360);assert.ok(landscape.height<=195);assert.ok(Math.abs(landscape.width/landscape.height-16/9)<1e-10);
 assert.equal(fitPreview(0,0,360,195),null);
 assert.deepEqual(fitPreview(1920,1080,960,540),{width:960,height:540})
});

import {audioWindow,audioSourceTime,volumeGain} from '../video-audio.mjs';
test('sound track trim, offset, volume and project-end guard',()=>{
 const t={start:100,end:900,offset:400,volume:50};assert.deepEqual(audioWindow(t,1000,1000),{start:100,end:700,offset:400,gain:.5,active:true});
 assert.equal(audioSourceTime(t,300,1000),null);assert.equal(audioSourceTime(t,500,1000),200);assert.throws(()=>volumeGain(150));
});
test('video editor mixes independent audio with offset and clip sound volume',async()=>{
 const c=await create(),r=await exportVideo(c,{inputs:[video],clips:[{source:0,start:0,end:1000,volume:30}],soundInput:wave,soundTrack:{start:0,end:600,offset:200,volume:60},width:128,height:96,mobile:true});
 assert.equal(detectBytes(r.bytes),'MP4');assert.ok(Math.abs(r.duration-1)<.15)
});
test('soundtrack offset creates silence before imported audio and volume is baked into the result',async()=>{
 const c=await create(),rms=async volume=>{
  const r=await exportVideo(c,{inputs:[video],clips:[{source:0,start:0,end:1000,mute:true}],soundInput:wave,soundTrack:{start:0,end:600,offset:200,volume},width:128,height:96,mobile:true});
  c.FS.writeFile('mix.mp4',r.bytes);c.reset();assert.equal(await c.exec('-v','error','-i','mix.mp4','-vn','-ac','1','-ar','48000','-f','s16le','out.pcm'),0);
  const bytes=c.FS.readFile('out.pcm'),dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const amp=(a,b)=>{let sum=0,n=0;for(let i=Math.round(a*48000);i<Math.round(b*48000);i++){const x=dv.getInt16(i*2,true);sum+=x*x;n++}return Math.sqrt(sum/n)};
  const result={early:amp(.02,.12),middle:amp(.32,.54)};c.FS.unlink('mix.mp4');c.FS.unlink('out.pcm');return result
 };
 const quiet=await rms(25),loud=await rms(75);assert.ok(loud.middle>200&&loud.middle>quiet.middle*2);assert.ok(loud.early<loud.middle*.05)
});

import {mediaSize,checkImportSize,checkVideoMetadata,mediaOpenError} from '../video-import-status.mjs';
test('video import reports individual size, combined size, duration, resolution and decoder reason',()=>{
 const MiB=1024**2;assert.equal(mediaSize(61*MiB),'61.00 МиБ');
 assert.throws(()=>checkImportSize({size:61*MiB}),/61.00 МиБ.*60 МиБ/);
 assert.throws(()=>checkImportSize({size:31*MiB},30*MiB),/Суммарно 61.00/);
 assert.doesNotThrow(()=>checkImportSize({size:45*MiB}));
 assert.throws(()=>checkVideoMetadata({duration:75000,width:1920,height:1080}),/75.00 с.*60 с/);
 assert.throws(()=>checkVideoMetadata({duration:5000,width:3840,height:2160}),/3840×2160.*Full HD/);
 assert.doesNotThrow(()=>checkVideoMetadata({duration:25000,width:1080,height:1920}));
 assert.match(mediaOpenError(4),/SDR MP4/);assert.match(mediaOpenError(3,'audio'),/декодирования аудио/);
});
