import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeScience,detectStructure,carryStructure,structureHint,applyDefaults,groupByScience,cleanTag} from './grammar-structure.js';
test('sciences are recognised in English, transliteration and Arabic',()=>{
 for(const [v,s] of [['Nahw','nahw'],['النحو','nahw'],['syntax','nahw'],['Sarf','sarf'],['الصَّرْف','sarf'],['morphology','sarf'],['Balagha','balagha'],['balaghah','balagha'],['البلاغة','balagha'],['علم البيان','balagha'],['rhetoric','balagha'],['علم المعاني','balagha'],['','other'],['cooking','other']])assert.equal(normalizeScience(v),s,v);
});
test('headings: science and lesson are detected from short lines; body text is ignored',()=>{
 const d=detectStructure('البلاغة\nالدرس السابع: التشبيه\nالتشبيه هو ... وفي هذا الكتاب نحو كذا وكذا طويل جدا جدا جدا جدا جدا جدا جدا جدا');
 assert.equal(d.science,'balagha');assert.match(d.lesson,/الدرس السابع/);
 assert.equal(detectStructure('Lesson 12 — Inna and its sisters\nsome text').lesson,'Lesson 12 — Inna and its sisters');
 assert.equal(detectStructure('هذه جملة عادية عن النحو والصرف ولا عنوان فيها أبدا ولا درس هنا ولا شيء من هذا القبيل في النص كله فعلا').science,undefined);
});
test('structure carries across pages until a new heading replaces it',()=>{
 let c=carryStructure(null,'Sarf\nLesson 3');assert.equal(c.science,'sarf');
 c=carryStructure(c,'مجرد نص بلا عناوين');assert.equal(c.science,'sarf');assert.equal(c.lesson,'Lesson 3');
 c=carryStructure(c,'Balagha\nLesson 4');assert.equal(c.science,'balagha');assert.equal(c.lesson,'Lesson 4');
});
test('hint and defaults: explicit science forces; lesson falls back; tags are cleaned',()=>{
 assert.match(structureHint({science:'nahw',lesson:'Lesson 2'}),/nahw[\s\S]*Lesson 2/);
 assert.match(structureHint({},{science:'sarf'}),/ALL of this material is SARF/);
 assert.equal(applyDefaults({grammarScience:'balaghah',lesson:''},{lesson:'  Level 9 · L7 '}).lesson,'Level 9 · L7');
 assert.equal(applyDefaults({grammarScience:'nahw'},{science:'sarf'}).grammarScience,'sarf');
 assert.equal(applyDefaults({grammarScience:'balaghah'},{}).grammarScience,'balagha');
 assert.equal(cleanTag('a   b\n c'),'a b c');
 const g=groupByScience([{grammarScience:'nahw'},{grammarScience:'balagha'},{grammarScience:'nahw'},{grammarScience:'weird'}]);
 assert.equal(g.nahw.length,2);assert.equal(g.balagha.length,1);assert.equal(g.other.length,1);
});
import {normalizeTables,tablesToText,textToTables} from './grammar-structure.js';
test('tables survive a text round trip and are sanitised',()=>{
 const t=[{title:'Past tense of فَعَلَ',headers:['Person','Singular'],rows:[['He','فَعَلَ'],['She','فَعَلَتْ']]}];
 const txt=tablesToText(t);
 assert.equal(txt,'# Past tense of فَعَلَ\nPerson | Singular\nHe | فَعَلَ\nShe | فَعَلَتْ');
 assert.equal(JSON.stringify(textToTables(txt)),JSON.stringify(t));
 assert.equal(textToTables('A | B\n1 | 2\n\nX | Y\n3 | 4').length,2);
 assert.equal(normalizeTables([{rows:[]},null,{rows:[['a']]}]).length,1);
 assert.equal(normalizeTables('nope').length,0);
 assert.equal(normalizeTables([{rows:[['x'.repeat(500)]]}])[0].rows[0][0].length,120);
});

import {tablesForStorage} from './grammar-structure.js';
{
  const st=tablesForStorage([{title:'t',headers:['a','b'],rows:[['1','2'],['3','4']]}]);
  assert.ok(st[0].rows.every(r=>!Array.isArray(r)&&Array.isArray(r.cells)),'no nested arrays in storage');
  assert.deepEqual(normalizeTables(st)[0].rows,[['1','2'],['3','4']]);
  console.log('ok tablesForStorage');
}
