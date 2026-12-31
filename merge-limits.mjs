import {MiB,limits} from './formats.js';
export const MERGE_TYPES=new Set(['PDF','JPEG','PNG','TIFF','HEIC','AVIF','BMP']);
export const MAX_MERGE_FILES=20,MAX_MERGE_PAGES=200,MAX_MERGE_FILE=30*MiB;
export function mergeLimits(policy=limits()){return {input:(policy.mobile?30:60)*MiB,output:(policy.mobile?40:80)*MiB,files:MAX_MERGE_FILES,pages:MAX_MERGE_PAGES}}
