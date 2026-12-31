// Timeline coordinates in milliseconds; only numbers (no command strings).
export const VIDEO_MAX_FILES=4,VIDEO_MAX_CLIPS=12,VIDEO_MAX_BYTES=60*1024**2,MIN_CLIP=150;
export const projectLimit=mobile=>mobile?30000:60000;
export const clipDuration=c=>c.end-c.start;
export const timelineDuration=clips=>clips.reduce((n,c)=>n+clipDuration(c),0);
export function locateClip(clips,time){
 const total=timelineDuration(clips);if(!clips.length)return null;
 time=Math.min(total,Math.max(0,Number(time)||0));let offset=0;
 for(let i=0;i<clips.length;i++){const c=clips[i],end=offset+clipDuration(c);if(time<end||i===clips.length-1)return {index:i,offset,sourceTime:c.start+Math.min(clipDuration(c),time-offset)};offset=end}
}
export function splitClip(clips,time){
 const p=locateClip(clips,time);if(!p||clips.length>=VIDEO_MAX_CLIPS)return null;
 const c=clips[p.index],at=Math.round(p.sourceTime);
 if(at-c.start<MIN_CLIP||c.end-at<MIN_CLIP)return null;
 return [...clips.slice(0,p.index),{...c,end:at},{...c,start:at},...clips.slice(p.index+1)];
}
export function trimClip(clips,index,start,end,sourceDuration){
 const c=clips[index];if(!c||!Number.isFinite(start)||!Number.isFinite(end))return null;
 start=Math.min(sourceDuration,Math.max(0,Math.round(start)));end=Math.min(sourceDuration,Math.max(0,Math.round(end)));
 if(end-start<MIN_CLIP)return null;
 return clips.map((x,i)=>i===index?{...x,start,end}:x)
}
export function validateTimeline(clips,durations,mobile){
 if(!Array.isArray(clips)||!clips.length||clips.length>VIDEO_MAX_CLIPS)throw Error('От 1 до 12 фрагментов.');
 for(const c of clips)if(!Number.isInteger(c.source)||!Number.isFinite(durations[c.source])||!Number.isInteger(c.start)||!Number.isInteger(c.end)||c.start<0||c.end-c.start<MIN_CLIP||c.end>durations[c.source]+50)throw Error('Неверные границы фрагмента.');
 const total=timelineDuration(clips);if(total>projectLimit(mobile))throw Error('Монтаж длиннее допустимого: '+projectLimit(mobile)/1000+' с.');
 return total
}
export function outputSize(width,height,quality=1080){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<2||height<2)throw Error('Не удалось определить размеры видео.');
 if(![720,1080].includes(quality))throw Error("Некорректное качество.");
 const long=quality===1080?1920:1280,k=Math.min(1,long/Math.max(width,height),quality/Math.min(width,height));return {width:Math.max(2,Math.floor(width*k/2)*2),height:Math.max(2,Math.floor(height*k/2)*2)}
}

// Native video is a replaced element: explicitly size it to the containing
// box rather than relying on a grid track's intrinsic minimum in WebKit.
export function fitPreview(width,height,boxWidth,boxHeight){
 if(![width,height,boxWidth,boxHeight].every(v=>Number.isFinite(v)&&v>0))return null;
 const scale=Math.min(boxWidth/width,boxHeight/height);
 return {width:Math.min(boxWidth,width*scale),height:Math.min(boxHeight,height*scale)};
}
