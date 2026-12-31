import {VIDEO_MAX_BYTES,MIN_CLIP} from './video-timeline.mjs?v=0163';
const MiB=1024**2;
export function mediaSize(size){return (size/MiB).toFixed(2)+' МиБ'}
export function checkImportSize(file,used=0){
 if(!file?.size)throw Error('Файл пуст.');
 if(file.size>VIDEO_MAX_BYTES)throw Error('Файл '+mediaSize(file.size)+' превышает 60 МиБ.');
 if(used+file.size>VIDEO_MAX_BYTES)throw Error('Суммарно '+mediaSize(used+file.size)+' из допустимых 60 МиБ. Освободите место в проекте.')
}
export function checkVideoMetadata({duration,width,height}){
 if(!Number.isFinite(duration)||duration<MIN_CLIP)throw Error('Не удалось определить длительность видео или видео короче 0,15 с.');
 if(duration>60050)throw Error('Длительность '+(duration/1000).toFixed(2)+' с превышает 60 с на исходный ролик.');
 if(!width||!height)throw Error('В файле нет доступной видеодорожки.');
 if(width*height>1920*1080||Math.max(width,height)>1920)throw Error('Разрешение '+width+'×'+height+' превышает Full HD. Сначала уменьшите видео.');
}
export function mediaOpenError(code,kind='video'){
 const name=kind==='audio'?'аудио':'видео';
 if(code===1)return 'Чтение '+name+' прервано. Выберите файл снова.';
 if(code===2)return 'Не удалось прочитать локальный файл '+name+'. Проверьте, скачан ли он на устройство.';
 if(code===3)return 'Ошибка декодирования '+name+'. Возможно, кодек не поддерживается браузером.';
 if(code===4)return 'Браузер не поддерживает кодек или контейнер '+name+'. '+(kind==='audio'?'Попробуйте WAV или MP3.':'Попробуйте SDR MP4 (H.264).');
 return 'Браузер не смог открыть '+name+'. Проверьте целостность файла.'
}
