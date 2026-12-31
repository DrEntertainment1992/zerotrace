export const SOUND_MAX_MS=180000;
export const SOUND_TYPES={MP3:'mp3',WAV:'wav',M4A:'mov',OGG:'ogg'};
export function volumeGain(value=100){if(!Number.isInteger(value)||value<0||value>100)throw Error('Громкость должна быть от 0 до 100%.');return value/100}
export function audioWindow(track,duration,total){
 if(!track||!Number.isInteger(track.start)||!Number.isInteger(track.end)||!Number.isInteger(track.offset)||track.start<0||track.end<=track.start||track.end>duration+50||track.offset<0||track.offset>60000)throw Error('Некорректные границы звуковой дорожки.');
 const gain=volumeGain(track.volume),end=Math.min(track.end,track.start+Math.max(0,total-track.offset));
 return {start:track.start,end,offset:track.offset,gain,active:end>track.start&&gain>0};
}
export function audioSourceTime(track,position,total){
 if(!track)return null;
 const t=position-track.offset+track.start;
 return position>=track.offset&&position<total&&t<track.end?t:null;
}
export function byteLength(input){return Number(input?.size??input?.byteLength)||0}
export async function mediaBytes(input){return new Uint8Array(typeof input?.arrayBuffer==='function'?await input.arrayBuffer():input)}
