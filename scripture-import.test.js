import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScriptureText,normalizeType,guessType,SCRIPTURE_TEMPLATE} from './scripture-import.js';
test('labelled blocks keep Arabic exactly, split quran vs hadith, and read multi-line fields',()=>{
 const {items,warnings}=parseScriptureText(SCRIPTURE_TEMPLATE);
 assert.equal(items.length,2);assert.equal(warnings.length,0);
 assert.equal(items[0].cardType,'quran_verse');assert.equal(items[0].front,'قُلْ هُوَ اللَّهُ أَحَدٌ');assert.equal(items[0].reference,'Al-Ikhlas 112:1');assert.equal(items[0].source,'Level 5 · Lessons 3–4');
 assert.equal(items[1].cardType,'hadith');assert.equal(items[1].back,'Actions are only by intentions.');
 const multi=parseScriptureText('TYPE: hadith\nFRONT: line one\nline two\nBACK: ok');
 assert.equal(multi.items[0].front,'line one\nline two');
});
test('type is guessed from the reference or text when TYPE is missing, and flagged as guessed',()=>{
 assert.equal(guessType({reference:'2:255'}),'quran_verse');assert.equal(guessType({reference:'Sahih Muslim 8'}),'hadith');
 assert.equal(guessType({front:'قَالَ رَسُولُ اللَّهِ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ كَذَا'}),'hadith');assert.equal(guessType({front:'﴿ يَا أَيُّهَا ﴾'}),'quran_verse');
 const r=parseScriptureText('REFERENCE: 1:2\nFRONT: الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ');
 assert.equal(r.items[0].cardType,'quran_verse');assert.equal(r.items[0].typeGuessed,true);
 assert.equal(normalizeType('Quran'),'quran_verse');assert.equal(normalizeType('Ayah'),'quran_verse');assert.equal(normalizeType('حديث'),'hadith');assert.equal(normalizeType('?'),'');
});
test('json, unlabelled paragraphs and bad entries are handled without losing text',()=>{
 const j=parseScriptureText(JSON.stringify([{type:'hadith',front:'F1',back:'B1'},{type:'quran',front:'F2',reference:'1:1'},{back:'no front'}]));
 assert.equal(j.items.length,2);assert.equal(j.warnings.length,1);assert.equal(j.items[1].cardType,'quran_verse');
 const p=parseScriptureText('نَصٌّ أَوَّلُ\n\nنَصٌّ ثَانٍ');
 assert.equal(p.items.length,2);assert.equal(p.items[0].cardType,'');assert(p.warnings.length>0);
 assert.deepEqual(parseScriptureText('   ').items,[]);
 assert(parseScriptureText('[not json').warnings[0].includes('JSON'));
});

import {normalizeType as _nt, guessType as _gt, parseScriptureText as _ps} from './scripture-import.js';
test('dua type is recognised and guessed', () => {
  assert.equal(_nt('Dua'), 'dua'); assert.equal(_nt("du'a"), 'dua'); assert.equal(_nt('دعاء'), 'dua');
  assert.equal(_gt({ reference: 'Hisn al-Muslim · before sleeping', front: 'x' }), 'dua');
  assert.equal(_gt({ reference: 'Al-Baqarah 2:201', front: 'رَبَّنَا آتِنَا' }), 'quran_verse');
  const r = _ps('TYPE: dua\nREFERENCE: Hisn al-Muslim\nFRONT: بِاسْمِكَ اللَّهُمَّ\nBACK: In Your name, O Allah'); 
  assert.equal(r.items[0].cardType, 'dua');
});
