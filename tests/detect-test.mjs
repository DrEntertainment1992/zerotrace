import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {inspectInput} from '../input-detect.js';
import {packZip} from '../zip-core.js?v=0218';
const f=(name,b)=>Object.assign(new Blob([b]),{name});
test('signature has priority over misleading extension',async()=>assert.equal((await inspectInput(f('fake.txt',await fs.readFile(new URL('./fixtures/tagged.png',import.meta.url))))).type,'PNG'));
test('text extension and UTF8',async()=>assert.equal((await inspectInput(f('a.csv','имя;код\nАнна;00123'))).type,'CSV'));
test('ambiguous text only offers safe text types',async()=>assert.deepEqual((await inspectInput(f('unknown','name,value\na,1'))).choices,['TXT','CSV','TSV','JSON','HTML']));
test('invalid binary cannot be forced into decoder',async()=>assert.deepEqual((await inspectInput(f('unknown.txt',new Uint8Array([0,5,0,180])))).choices,[]));
test('ZIP with wrong text extension',async()=>assert.equal((await inspectInput(f('a.txt',packZip([{name:'file.txt',bytes:new Uint8Array([65])}])))).type,'ZIP'));
for(const [type,member] of [['DOCX','word/document.xml'],['XLSX','xl/workbook.xml']])test('recognizes '+type+' with missing extension',async()=>{const bytes=packZip([{name:'[Content_Types].xml',bytes:new Uint8Array([65])},{name:member,bytes:new Uint8Array([65])}]);assert.equal((await inspectInput(f('unknown',bytes))).type,type)});
test('size limit preserved',async()=>assert.rejects(inspectInput(f('empty',''))));

import {converterFileLimit,checkConverterSize} from '../converter-limits.mjs';
test('large-file detection is format-specific and checks the signature, not the filename',async()=>{
 const MiB=1024**2,mobile={mobile:true},desktop={mobile:false};
 const png=await fs.readFile(new URL('./fixtures/tagged.png',import.meta.url));
 const realSignature=Object.assign(new Blob([png,new Uint8Array(31*MiB)]),{name:'photo.txt'});
 assert.equal((await inspectInput(realSignature,mobile)).type,'PNG');
 assert.equal(converterFileLimit('TIFF',desktop),100*MiB);
 assert.equal(converterFileLimit('PDF',mobile),60*MiB);assert.equal(converterFileLimit('SVG',desktop),5*MiB);
 assert.throws(()=>checkConverterSize(61*MiB,'PNG',mobile));assert.throws(()=>checkConverterSize(31*MiB,'ZIP',desktop));
 assert.doesNotThrow(()=>checkConverterSize(95*MiB,'PDF',desktop))
});

import {localPDFTask} from '../pdf-local-range.mjs';
import {PDFDocument} from '../vendor/pdf-lib/pdf-lib.mjs';
import * as pdfjs from '../vendor/pdfjs/pdf.mjs';
test('local PDF.js range transport reads only necessary ranges of a PDF with a large attachment',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,100]);
 const data=new Uint8Array(2*1024*1024);let n=1234;for(let i=0;i<data.length;i++){n=(n*1664525+1013904223)>>>0;data[i]=n>>>24}
 await doc.attach(data,'local.bin',{mimeType:'application/octet-stream'});
 const blob=new Blob([await doc.save()]),range=localPDFTask(pdfjs,blob,{isEvalSupported:false,useWasm:false});
 try{const parsed=await range.task.promise;assert.equal(parsed.numPages,1);const page=await parsed.getPage(1);assert.equal(page.getViewport({scale:1}).width,200);assert.ok(range.requestCount>0);assert.ok(range.readBytes<blob.size/2)}finally{await range.task.destroy()}
});
