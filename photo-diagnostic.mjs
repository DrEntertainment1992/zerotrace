import {imageInfo,MiB} from './formats.js';
export function photoHeader(raw,type){
 const h={type};
 try{const info=imageInfo(raw,type);h.width=info.width;h.height=info.height;h.bits=info.bits?.filter(Number.isFinite)}catch{}
 return h
}
export function describePhotoError(header,size,mobile,message){
 const h=header||{},meta=[h.type||'не определён',Number.isFinite(size)?(size/MiB).toFixed(2)+' МиБ':'',h.width&&h.height?h.width+' × '+h.height:'',h.bits?.length?h.bits.join('/')+' бит (заголовок)':''].filter(Boolean).join(' · ');
 return 'ZeroTrace V0.14.4\n'+meta+'\nРежим: '+(mobile?'мобильный':'настольный')+'\nПричина: '+String(message||'Не удалось открыть файл').slice(0,600)
}
