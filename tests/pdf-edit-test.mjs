import {test} from 'node:test';import {deflateSync} from 'node:zlib';import {crc32} from '../zip-core.js?v=0225';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import vm from 'node:vm';
import {PDFDocument,PDFName,PDFRawStream,PDFArray,degrees,rgb} from '../vendor/pdf-lib/pdf-lib.mjs';import {inspectEditable,rectangle,rasterSize,exportEditedPDF,placement,validateOperation} from '../pdf-edit-core.mjs';
import {inspectPDFColor} from '../pdf-color.js';
const n=s=>PDFName.of(s);let fontkit,fontBytes;
async function font(){if(!fontkit){const ctx={module:{exports:{}},exports:{},console,Uint8Array,ArrayBuffer,DataView,TextDecoder,TextEncoder,setTimeout,clearTimeout};vm.createContext(ctx);vm.runInContext(await fs.readFile(new URL('../vendor/pdf-editor/fontkit.js',import.meta.url),'utf8'),ctx);fontkit=ctx.module.exports;fontBytes=new Uint8Array(await fs.readFile(new URL('../vendor/pdf-editor/editor-sans.ttf',import.meta.url)))}return {fontkit,fontBytes}}
function vp(w,h,r=0){if(r===90)return {width:h,height:w,userUnit:1,convertToPdfPoint:(x,y)=>[y,x]};return {width:w,height:h,userUnit:1,convertToPdfPoint:(x,y)=>[x,h-y]}}
async function fixture(){const pdf=await PDFDocument.create();for(const t of ['SECRET-A','KEEP-B','KEEP-C']){const p=pdf.addPage([200,100]);p.drawText(t,{x:10,y:30,size:12})}pdf.getPage(1).setRotation(degrees(90));return pdf.save()}
function makePNG(w,h){const chunk=(type,data)=>{const head=Buffer.alloc(8);head.writeUInt32BE(data.length);head.write(type,4);const sum=Buffer.alloc(4);sum.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),data])));return Buffer.concat([head,data,sum])};const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc((w*3+1)*h))),chunk('IEND',Buffer.alloc(0))])}
const textop={type:'text',x:10,y:10,size:12,color:'#ee0000',text:'Привет 42'};
test('editor geometry and DPI bounds',()=>{assert.deepEqual(rectangle({x:12,y:30},{x:2,y:4}),{x:2,y:4,w:10,h:26});assert.deepEqual(rasterSize(144,72,300,true),{w:600,h:300});assert.throws(()=>rasterSize(3500,3500,600,true));assert.throws(()=>validateOperation({...textop,color:'red'},100,100));assert.equal(placement(vp(200,100,90)).angle,90)});
test('editor copies original vector page and adds Cyrillic Unicode text',async()=>{const bytes=await fixture(),source=await inspectEditable(bytes);const ops=new Map([[1,[textop]]]);const r=await exportEditedPDF(bytes,source,ops,{...await font(),viewportFor:async i=>vp(200,100,i===1?90:0),dpi:300});const pdf=await PDFDocument.load(r.bytes);assert.equal(r.rasterPages,0);assert.equal(r.vectorPages,1);assert.equal(pdf.getPageCount(),3);assert.equal(pdf.getPage(1).getRotation().angle,90);assert.equal(pdf.getPage(1).getSize().width,200);assert.ok(pdf.context.enumerateIndirectObjects().some(([,o])=>o?.has?.(n('FontFile2'))))});
test('erase creates fresh raster page with ICC, no source page contents',async()=>{const bytes=await fixture(),source=await inspectEditable(bytes);const ops=new Map([[0,[{type:'erase',x:1,y:1,w:199,h:60,color:'#ffffff'},textop]]]);const png=makePNG(834,417);const r=await exportEditedPDF(bytes,source,ops,{...await font(),viewportFor:async i=>vp(200,100,i===1?90:0),renderErased:async(_,ops,d)=>{assert.deepEqual(d,{w:834,h:417});return png},dpi:300});const pdf=await PDFDocument.load(r.bytes);assert.equal(r.rasterPages,1);assert.equal(pdf.getPageCount(),3);assert.deepEqual(pdf.getPage(0).getSize(),{width:200,height:100});const objects=pdf.context.enumerateIndirectObjects();assert.ok(objects.some(([,o])=>o instanceof PDFRawStream&&o.dict.get(n('Subtype'))?.toString()==='/Image'&&o.dict.get(n('ColorSpace')) instanceof PDFArray))});
test('editor refuses interactive PDFs',async()=>{const p=await PDFDocument.create();p.addPage();p.addJavaScript('x','app.alert("hi")');await assert.rejects(inspectEditable(await p.save()),/актив|интерактив/)});

test('erased page keeps a compatible embedded ICC exactly; incompatible ICC is rejected',async()=>{
 const b=new Uint8Array(await fs.readFile(new URL('./fixtures/pdf-tagged.pdf',import.meta.url)));const source=await inspectEditable(b);const page=source.getPage(0);const {width,height}=page.getSize(),ops=new Map([[0,[{type:'erase',x:0,y:0,w:1,h:1,color:'#ffffff'}]]]);
 const r=await exportEditedPDF(b,source,ops,{dpi:300,viewportFor:async()=>vp(width,height),renderErased:async(_,__,d)=>makePNG(d.w,d.h)});const a=await inspectPDFColor(b),z=await inspectPDFColor(r.bytes);assert.deepEqual(z.icc,a.icc);assert.equal(z.sourceMatched,true);
 const w=new Uint8Array(await fs.readFile(new URL('./fixtures/pdf-wide.pdf',import.meta.url)));const ws=await inspectEditable(w);await assert.rejects(exportEditedPDF(w,ws,ops,{dpi:300,viewportFor:async()=>vp(100,100),renderErased:async()=>{throw Error('must not render')}}),/несовместимые|цветовых/);
});

import {textBounds,hitText,placeText,applyTextHistory} from '../text-objects.mjs';
test('text selection prefers exact topmost hit, supports multiline and touch tolerance',()=>{
 const measure=(s,size)=>s.length*size*.5;
 const a={type:'text',text:'abc\ndef',x:10,y:20,size:20,color:'#000000'},b={...a,x:30,y:25};
 assert.ok(Math.abs(textBounds(a,measure).h-48.6)<1e-9);assert.equal(textBounds(a,measure).w,30);
 assert.equal(hitText([a,b],{x:35,y:30},measure,15),1);
 assert.equal(hitText([a,b],{x:19,y:30},measure,15),0);
 assert.equal(hitText([a],{x:5,y:30},measure,8),0);
 assert.equal(hitText([a,{type:'erase',x:10,y:20,w:30,h:50}],{x:20,y:30},measure,8),-1);
});
test('moving and resizing text replaces one object and undo redo restore exactly',()=>{
 const measure=(s,size)=>s.length*size*.5;
 const original={type:'text',text:'ABC',x:10,y:20,size:12,color:'#123456'};
 const after=placeText({...original,size:24},80,90,100,100,measure);
 assert.equal(after.x,64);assert.ok(after.y+textBounds(after,measure).h<=100);
 const list=[original,{type:'erase',x:0,y:0,w:1,h:1,color:'#ffffff'}],entry={slot:0,before:original,o:after};
 applyTextHistory(list,entry);assert.equal(list.length,2);assert.equal(list[0],after);
 applyTextHistory(list,entry,true);assert.equal(list[0],original);
 applyTextHistory(list,entry);assert.equal(list[0],after);
});

import {textHandles,hitTextHandle,resizeText,MIN_TEXT_SIZE,MAX_TEXT_SIZE} from '../text-objects.mjs';
test('four resize handles scale font proportionally and preserve opposite corner',()=>{
 const measure=(s,size)=>s.length*size*.5, o={...textop,text:'ABCD',x:100,y:100,size:20};
 const b=textBounds(o,measure);
 for(const corner of ['se','nw','ne','sw']){
  const left=corner.endsWith('w'),top=corner.startsWith('n');
  const next=resizeText(o,corner,(left?-1:1)*b.w,(top?-1:1)*b.h,400,400,measure);
  const a=textBounds(next,measure);
  assert.equal(next.size,40);assert.equal(next.color,o.color);assert.equal(next.text,o.text);
  assert.ok(Math.abs((left?a.x+a.w:a.x)-(left?b.x+b.w:b.x))<1e-8);
  assert.ok(Math.abs((top?a.y+a.h:a.y)-(top?b.y+b.h:b.y))<1e-8);
 }
 const h=textHandles(o,measure,2,2,400,400);assert.equal(h.handles.length,4);
 assert.equal(hitTextHandle(h.handles,h.handles[0],2,2).corner,'se');
 assert.equal(hitTextHandle(h.handles,{x:10,y:10},2,2),null);
 assert.equal(textHandles(o,measure,2,2,400,400,true).handles.length,1);
});
test('resize clamps to page, positive size and export-supported bounds',()=>{
 const measure=(s,size)=>s.length*size*.5,o={...textop,text:'ABCD',x:50,y:50,size:20};
 const next=resizeText(o,'se',1000,1000,120,100,measure),r=textBounds(next,measure);
 assert.ok(r.x+r.w<=120);assert.ok(r.y+r.h<=100);
 assert.equal(resizeText(o,'se',-1000,-1000,120,100,measure).size,MIN_TEXT_SIZE);
 assert.equal(resizeText({...o,x:0,y:0},'se',10000,10000,20000,20000,measure).size,MAX_TEXT_SIZE);
 assert.doesNotThrow(()=>validateOperation({...o,size:MAX_TEXT_SIZE},2000,2000));
 assert.throws(()=>validateOperation({...o,size:MAX_TEXT_SIZE+1},2000,2000));
});
