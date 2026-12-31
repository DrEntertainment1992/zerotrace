import {imageInfo,MiB} from './formats.js';
export function photoHeader(raw,type){
 const h={type};
 try{const info=imageInfo(raw,type);h.width=info.width;h.height=info.height;h.bits=info.bits?.filter(Number.isFinite)}catch{}
 if(type==='PNG'&&raw.length>=33){const d=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);h.color=raw[25];h.interlace=raw[28];h.tags=[];for(let p=8,n=0;p+12<=raw.length&&n++<10000;){const k=d.getUint32(p),end=p+12+k;if(end>raw.length)break;const tag=String.fromCharCode(...raw.subarray(p+4,p+8));if(tag==='cICP'&&k===4)h.cicp=Array.from(raw.subarray(p+8,p+12));if(['eXIf','tRNS','acTL','iCCP','cICP','mDCv','cLLi','gAMA','cHRM','pHYs','sRGB'].includes(tag)&&!h.tags.includes(tag))h.tags.push(tag);p=end}}
 return h
}
export function describePhotoError(header,size,mobile,message){
 const h=header||{},meta=[h.type||'не определён',Number.isFinite(size)?(size/MiB).toFixed(2)+' МиБ':'',h.width&&h.height?h.width+' × '+h.height:'',h.bits?.length?h.bits.join('/')+' бит (заголовок)':''].filter(Boolean).join(' · ');
 return 'ZeroTrace V0.15.2\n'+meta+'\nРежим: '+(mobile?'мобильный':'настольный')+(h.type==='PNG'?'\nPNG: color='+h.color+'; interlace='+h.interlace+'; tags='+h.tags?.join(', ')+(h.cicp?' · cICP='+h.cicp.join('/'):''):'')+'\nПричина: '+String(message||'Не удалось открыть файл').slice(0,600)
}
