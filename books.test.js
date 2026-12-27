import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePage,hitTest,cropRect,newBookId,emptyLibrary,normalizeLibrary,addBook,updateBook,removeBook,booksByShelf,STATUSES} from './books.js';

// Synthetic page: 600x400 white, black "words" as filled rectangles. Lines at y=60-84 and y=140-166; line 1 has 3 words, line 2 has 2.
function page(){
  const w=600,h=400,d=new Uint8ClampedArray(w*h*4).fill(255);
  const box=(x0,y0,x1,y1,rgb=[0,0,0])=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*w+x)*4;d[i]=rgb[0];d[i+1]=rgb[1];d[i+2]=rgb[2];}};
  // Arabic reads right-to-left: first word is the rightmost
  box(480,60,560,84); box(360,60,450,84); box(200,62,330,84);
  box(430,140,540,166); box(150,140,380,166);
  box(40,300,560,380,[200,0,0]);                 // a coloured picture/stamp (should be ignored)
  return {d,w,h};
}
test('analyzePage finds the text lines and the words in each line, right to left order is kept by x',()=>{
  const {d,w,h}=page(); const lines=analyzePage(d,w,h);
  assert.equal(lines.length,2);
  assert.equal(lines[0].words.length,3); assert.equal(lines[1].words.length,2);
  assert.ok(lines[0].y0<=62&&lines[0].y1>=82);
  const xs=lines[0].words.map(x=>x.x0); assert.deepEqual(xs,[...xs].sort((a,b)=>a-b));
});
test('tightly spaced lines (tashkeel nearly touching) stay separate lines',()=>{
  const w=600,h=300,d=new Uint8ClampedArray(w*h*4).fill(255);
  const box=(x0,y0,x1,y1)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=0;}};
  for(const y of [40,66,92,118]) box(100,y,500,y+24); // 24px lines with only a 2px gap
  assert.equal(analyzePage(d,w,h).length,4);
});
test('hitTest maps a tap to the right line and word, tolerating small misses',()=>{
  const {d,w,h}=page(); const lines=analyzePage(d,w,h);
  const hit=hitTest(lines,500,72); assert.equal(hit.li,0); assert.ok(hit.word.x0>=480&&hit.word.x1<=560);
  const near=hitTest(lines,395,95);               // just below line 1, over the middle word
  assert.equal(near.li,0); assert.ok(near.word.x0<=395&&near.word.x1>=395);
  assert.equal(hitTest(lines,300,230),null);      // empty space between lines far from text
  assert.equal(hitTest(lines,100,350),null);      // coloured picture is not text
});
test('cropRect covers the whole line with padding and stays inside the page',()=>{
  const {d,w,h}=page(); const lines=analyzePage(d,w,h); const r=cropRect(lines[0],w,h);
  assert.ok(r.x<=200&&r.x+r.w>=560); assert.ok(r.y<=60&&r.y+r.h>=84); assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h);
});
test('library: add, update, remove, and shelves',()=>{
  let lib=emptyLibrary();
  const a=newBookId(); const b=newBookId(); assert.notEqual(a,b);
  lib=addBook(lib,{id:a,title:'Book A',pageCount:10});
  lib=addBook(lib,{id:b,kind:'wish',title:'Wish B',author:'X'});
  assert.equal(lib.books.length,2);
  assert.equal(lib.books.find(x=>x.id===a).status,'toread');
  lib=updateBook(lib,a,{status:'reading',lastPage:4});
  assert.deepEqual(booksByShelf(lib,'reading').map(x=>x.id),[a]);
  assert.deepEqual(booksByShelf(lib,'wishlist').map(x=>x.id),[b]);
  assert.deepEqual(booksByShelf(lib,'toread'),[]);
  lib=removeBook(lib,a); assert.equal(lib.books.length,1);
  assert.deepEqual(STATUSES,['toread','reading','done']);
});
test('normalizeLibrary repairs bad or missing data',()=>{
  assert.deepEqual(normalizeLibrary(null).books,[]);
  const l=normalizeLibrary({books:[{id:'x',title:'T',status:'weird',pageCount:'12'},{nope:1}]});
  assert.equal(l.books.length,1); assert.equal(l.books[0].status,'toread'); assert.equal(l.books[0].pageCount,12);
});

import {emptyNotes,normalizeNotes,strokePath,eraseAt,notesEmpty,textBox} from './books.js';
test('notes: normalize drops junk and keeps good strokes/texts',()=>{
  const n=normalizeNotes({strokes:[{id:'a',t:'hl',c:'#ff0',w:0.02,pts:[[0.1,0.1],[0.2,0.1],['x',1]]},{pts:[]},null],texts:[{id:'t',x:.1,y:.2,s:'hi',f:'nope'},{s:'  '}]});
  assert.equal(n.strokes.length,1);assert.equal(n.strokes[0].pts.length,2);assert.equal(n.strokes[0].t,'hl');
  assert.equal(n.texts.length,1);assert.equal(n.texts[0].f,'sans');assert.ok(notesEmpty(emptyNotes()));assert.ok(!notesEmpty(n));
});
test('notes: strokePath is smooth and handles a single dot',()=>{
  assert.match(strokePath([[0.1,0.1]]),/^M0\.1 0\.1L/);
  assert.match(strokePath([[0,0],[0.1,0],[0.2,0.1],[0.3,0.1]]),/^M0 0Q/);assert.equal(strokePath([]),'');
});
test('notes: eraser removes touched strokes and texts only',()=>{
  const base={v:1,strokes:[{id:'1',t:'pen',c:'#000',w:0.006,pts:[[0.1,0.1],[0.5,0.1]]},{id:'2',t:'pen',c:'#000',w:0.006,pts:[[0.1,0.5],[0.5,0.5]]}],texts:[{id:'t',x:0.1,y:0.8,s:'hello',c:'#000',f:'sans',size:0.03}]};
  let r=eraseAt(base,0.3,0.102,0.01);assert.ok(r.changed);assert.deepEqual(r.notes.strokes.map(s=>s.id),['2']);assert.equal(r.notes.texts.length,1);
  r=eraseAt(base,0.9,0.9,0.01);assert.ok(!r.changed);assert.equal(r.notes,base);
  const b=textBox(base.texts[0]);r=eraseAt(base,(b.x0+b.x1)/2,(b.y0+b.y1)/2,0.005);assert.equal(r.notes.texts.length,0);
});


import {addBookWord,removeBookWord,normalizeWords} from './books.js';
test('book words: add, de-duplicate per page, normalise, remove',()=>{
  let lib=addBook(emptyLibrary(),{id:'b1',title:'T'});
  lib=addBookWord(lib,'b1',{ar:' الرَّحْمَن ',en:'The Most Gracious',page:20,cardId:'c1',deck:'d1'});
  lib=addBookWord(lib,'b1',{ar:'الرَّحْمَن',en:'again',page:20});
  lib=addBookWord(lib,'b1',{ar:'الرَّحْمَن',en:'other page',page:21});
  lib=addBookWord(lib,'b1',{ar:'',page:3});
  lib=addBookWord(lib,'zzz',{ar:'x',page:1});
  const w=lib.books[0].words; assert.equal(w.length,2); assert.equal(w[0].ar,'الرَّحْمَن'); assert.equal(w[0].page,20); assert.ok(w[0].t>0);
  assert.deepEqual(normalizeWords('nope'),[]);
  lib=removeBookWord(lib,'b1',0); assert.equal(lib.books[0].words.length,1); assert.equal(lib.books[0].words[0].page,21);
  assert.equal(normalizeLibrary(JSON.parse(JSON.stringify(lib))).books[0].words.length,1); // survives save/load
});

test('roadmap: order within a type, favourite pages, merging the list without duplicates',async()=>{
  const B=await import('./books.js'); const {ROADMAP_SEED}=await import('./roadmap-seed.js');
  let lib=B.addBook(B.emptyLibrary(),{id:'x1',title:"Al-Qira'a ar-Rashida 1-3 (Nadwi)",status:'reading',lastPage:40,pageCount:345});
  let r=B.mergeRoadmap(lib,ROADMAP_SEED); lib=r.lib;
  assert.equal(r.matched,1); assert.equal(r.added,ROADMAP_SEED.length-1);
  assert.equal(lib.books.find(b=>b.id==='x1').seg,'reading'); assert.equal(lib.books.find(b=>b.id==='x1').lastPage,40);
  const again=B.mergeRoadmap(lib,ROADMAP_SEED); assert.equal(again.added,0); assert.equal(again.lib.books.length,lib.books.length);
  const reading=B.rankedInSeg(lib,'reading'); assert.equal(reading[0].rank,1);
  const last=reading[reading.length-1]; lib=B.moveInSeg(lib,last.id,'top'); assert.equal(B.rankedInSeg(lib,'reading')[0].id,last.id);
  const second=B.rankedInSeg(lib,'reading')[1]; lib=B.moveInSeg(lib,second.id,-1); assert.equal(B.rankedInSeg(lib,'reading')[0].id,second.id);
  assert.equal(B.rankedInSeg(lib,'nahw')[0].rank,1);
  lib=B.toggleFav(lib,'x1',7); lib=B.toggleFav(lib,'x1',3); assert.deepEqual(lib.books.find(b=>b.id==='x1').favs,[3,7]);
  lib=B.toggleFav(lib,'x1',3); assert.deepEqual(lib.books.find(b=>b.id==='x1').favs,[7]);
  assert.equal(B.normalizeLibrary({books:[{id:'q',title:'t',seg:'nonsense',level:'Z9'}]}).books[0].seg,'');
});
