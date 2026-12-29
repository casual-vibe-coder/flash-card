import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {transformSync} from 'esbuild';
import * as icons from 'lucide-react';
import {cardFromLookup} from './word-lookup.js';
import {SCIENCES,SCIENCE_LABEL,SCIENCE_AR,cleanTag,normalizeTables,tablesToText,textToTables,tablesForStorage} from './grammar-structure.js';
const source=fs.readFileSync(new URL('./App.jsx',import.meta.url),'utf8');
const start=source.indexOf('let _deckApi='),end=source.indexOf('function WordPopup(',start);
const compiled=transformSync(source.slice(start,end)+'\nglobalThis.api={setScriptureEnglishFirst,GrammarCardForm,DeckPicker,ManualCardForm,ManualFace,buildManualCard,refactorMerge,defaultDeckId,_deckApi};',{loader:'jsx',jsxFactory:'React.createElement'}).code;
const ctx={React,SCIENCES,SCIENCE_LABEL,SCIENCE_AR,cleanTag,normalizeTables,tablesToText,textToTables,tablesForStorage,...icons,useState:React.useState,useEffect:()=>{},FORM_LABELS:{past:'Past'},lookupWord:async()=>({}),cardFromLookup,RefreshCw:icons.RefreshCw};
vm.createContext(ctx);vm.runInContext(compiled,ctx);
ctx.setScriptureEnglishFirst=ctx.api.setScriptureEnglishFirst;
const {GrammarCardForm,DeckPicker,ManualCardForm,ManualFace,buildManualCard,refactorMerge,defaultDeckId}=ctx.api;
const html=n=>renderToStaticMarkup(n);

test('capture deck is the default; falls back to first vocab deck; grammar decks never default',()=>{
 const decks=[{id:'g',title:'G',deckType:'grammar'},{id:'a',title:'A'},{id:'b',title:'B',isCapture:true}];
 assert.equal(defaultDeckId(decks),'b');
 assert.equal(defaultDeckId([decks[0],decks[1]]),'a');
 assert.equal(defaultDeckId([]),'');
});
test('deck picker marks the capture deck and offers inline new-deck creation',()=>{
 const out=html(React.createElement(DeckPicker,{decks:[{id:'a',title:'Madinah'},{id:'b',title:'Capture',isCapture:true}],value:'b',onChange(){}}));
 assert(out.includes('★ Capture'));assert(out.includes('New deck'));assert(out.includes('Madinah'));
});
test('manual card saves front/back/reference exactly as typed and never gets generated fields',()=>{
 const typed='  بِسْمِ اللَّهِ  \nالرَّحْمَنِ ';
 const card=buildManualCard({id:'c1'},{cardType:'hadith',front:typed,back:'In the name of God',reference:'Bukhari 1',notes:''});
 assert.equal(card.front,typed);assert.equal(card.back,'In the name of God');assert.equal(card.wordType,'manual');assert.equal(card.isManual,true);
 assert.equal(JSON.stringify(card.forms),'{}');assert.equal(card.status,'new');assert.equal(card.reference,'Bukhari 1');
 // editing the back leaves the front untouched
 const edited=buildManualCard(card,{cardType:'hadith',front:card.front,back:'changed',reference:card.reference,notes:''});
 assert.equal(edited.front,typed);assert.equal(edited.back,'changed');assert.equal(edited.id,'c1');
});
test('manual form needs only Front and a deck; edit form is pre-filled and has no deck picker',()=>{
 const add=html(React.createElement(ManualCardForm,{decks:[{id:'a',title:'A'}],onSave(){},onBack(){}}));
 assert(add.includes('Add Hadith / Verse'));assert(add.includes('disabled'));assert(add.includes('Saved exactly as typed'));
 const edit=html(React.createElement(ManualCardForm,{initial:{id:'c1',cardType:'hadith',front:'F-text',back:'B-text'},decks:[],onSave(){},onBack(){}}));
 assert(edit.includes('F-text')&&edit.includes('B-text'));assert(!edit.includes('Choose a deck'));
});
test('review faces: English first then Arabic (default), reference and notes only on the back',()=>{
 const card={cardType:'quran_verse',front:'الفاتحة',back:'The Opening',reference:'1:1',notes:'n1'};
 const f=html(React.createElement(ManualFace,{card,side:'front'})),b=html(React.createElement(ManualFace,{card,side:'back'}));
 assert(f.includes('The Opening')&&!f.includes('الفاتحة')&&!f.includes('1:1'));assert(b.includes('الفاتحة')&&b.includes('1:1')&&b.includes('n1'));
 // no translation => Arabic stays on the front
 const bare={cardType:'dua',front:'اللهم'};const bf=html(React.createElement(ManualFace,{card:bare,side:'front'}));assert(bf.includes('اللهم'));
 // setting off => typed order
 ctx.setScriptureEnglishFirst(false);
 const f2=html(React.createElement(ManualFace,{card,side:'front'}));assert(f2.includes('الفاتحة')&&!f2.includes('The Opening'));
 ctx.setScriptureEnglishFirst(true);
});
test('re-factor keeps sentence, notes, review state and aids; clears needsLookup; wrong plural is fixed',()=>{
 const card={id:'c9',wordType:'noun',arabicBase:'كتب',english:'book',forms:{singular:'كتب',plural:'كتابات',synonym:'مصحف'},notes:'my note',
  source:{text:'قرأت الكُتُب',type:'sentence',name:''},srsReps:4,srsNextReview:99,status:'known',aidByForm:{singular:{sentence:'x'}},needsLookup:true};
 const next=cardFromLookup({word:'الكُتُب',baseForm:'كِتَاب',meaning:'book',partOfSpeech:'noun',plural:'كُتُب',confidence:'high'},{surface:'الكُتُب',context:card.source.text});
 const m=refactorMerge(card,next);
 assert.equal(m.arabicBase,'كِتَاب');assert.equal(m.forms.plural,'كُتُب');assert.equal(m.forms.synonym,'مصحف');
 assert.equal(m.notes,'my note');assert.equal(m.source.text,'قرأت الكُتُب');assert.equal(m.srsReps,4);assert.equal(m.status,'known');assert.deepEqual(m.aidByForm,card.aidByForm);
 assert.equal(m.needsLookup,undefined);assert.equal(m.id,'c9');
});

test('re-factor to a different word updates the meaning too; same word keeps the learner\'s meaning; can be overridden',()=>{
 const card={id:'c7',wordType:'verb',arabicBase:'كَتَمَ',english:'to write',forms:{past:'كَتَمَ'},source:{text:'',type:'sentence',name:''}};
 const other=cardFromLookup({word:'كتب',baseForm:'كَتَبَ',meaning:'to write down',partOfSpeech:'verb',confidence:'high'},{surface:'كتب'});
 assert.equal(refactorMerge(card,other).english,'to write down');
 assert.equal(refactorMerge(card,other,{keepMeaning:true}).english,'to write');
 const same=cardFromLookup({word:'كتم',baseForm:'كَتَمَ',meaning:'to conceal',partOfSpeech:'verb',confidence:'high'},{surface:'كتم'});
 const mine={...card,english:'to hide (my wording)'};
 assert.equal(refactorMerge(mine,same).english,'to hide (my wording)');
 assert.equal(refactorMerge(mine,same,{keepMeaning:false}).english,'to conceal');
});

test('grammar card editor shows science, lesson, section, explanation and examples for fixing tags',()=>{
 const card={id:'g1',wordType:'grammar',english:'Simile types',arabicBase:'أَنْوَاعُ التَّشْبِيهِ',grammarScience:'balagha',lesson:'Level 9 · Lesson 7',section:'التشبيه',grammar:{explanation:'Five kinds of tashbih.',examples:[{ar:'زَيْدٌ كَالأَسَدِ',en:'mursal mujmal'}]}};
 const out=html(React.createElement(GrammarCardForm,{card,onSave(){},onBack(){}}));
 assert(out.includes('Level 9 · Lesson 7'));assert(out.includes('التشبيه'));assert(out.includes('Five kinds of tashbih.'));assert(out.includes('زَيْدٌ كَالأَسَدِ'));
 assert(out.includes('Balagha')&&out.includes('Nahw')&&out.includes('Sarf'));
});

test('grammar card editor shows existing tables in the editable text box',()=>{
 const card={id:'g2',wordType:'grammar',english:'Past tense',arabicBase:'الماضي',grammarScience:'sarf',lesson:'FCA L3',section:'',grammar:{explanation:'x',examples:[],tables:[{title:'Past of فَعَلَ',headers:['Person','Form'],rows:[['He','فَعَلَ']]}]}};
 const out=html(React.createElement(GrammarCardForm,{card,onSave(){},onBack(){}}));
 assert(out.includes('Past of'));assert(out.includes('Person | Form'));assert(out.includes('He | '));
});
