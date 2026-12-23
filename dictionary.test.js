import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeArabic,createIndex,searchDictionary,entriesForLetter,splitArabicTokens,LETTERS,letterOf} from './dictionary.js';

const entries=[
 {id:0,h:'امْتَحَنَ',n:'امتحن',t:'verb',p:'يَمْتَحِنُ امْتِحَانًا',pg:60,s:[{d:'اخْتَبَرَ، قَاسَ',e:['يَمْتَحِنُ المُعَلِّمُ تَلَامِيذَهُ']}]},
 {id:1,h:'امْتِحَان',n:'امتحان',t:'noun',see:'امْتَحَنَ',pg:60},
 {id:2,h:'كِتَاب',n:'كتاب',t:'noun',pl:'كُتُب',pg:300,s:[{d:'مَجْمُوعَةُ أَوْرَاقٍ',e:[]}]},
 {id:3,h:'مَكْتَبَة',n:'مكتبه',t:'noun',pl:'مَكْتَبَات',pg:310,s:[{d:'مَكَانُ الكُتُبِ',e:[]}]},
 {id:4,h:'أَسَد',n:'اسد',t:'noun',pl:'أُسُود',pg:10,s:[{d:'حَيَوَانٌ مُفْتَرِسٌ',e:[]}]},
 {id:6,h:'كَاتِب',n:'كاتب',t:'noun',pl:'كُتَّاب',pg:301,s:[{d:'مَنْ يَكْتُبُ',e:[]}]},
 {id:5,h:'يَوْم',n:'يوم',t:'noun',pl:'أَيَّام',pg:380,s:[{d:'مِنْ طُلُوعِ الشَّمْسِ',e:[]}]},
];
const keys={'كاتب':[6],'امتحن':[0],'يمتحن':[0],'امتحانا':[0],'امتحان':[1],'كتاب':[6,2],'كتب':[2],'مكتبه':[3],'مكتبات':[3],'اسد':[4],'اسود':[4],'يوم':[5],'ايام':[5]};
const idx=createIndex(entries,keys);

test('normalizeArabic strips vowels, unifies alef/ya/ta marbuta',()=>{
  assert.equal(normalizeArabic('أَسَدٌ'),'اسد');
  assert.equal(normalizeArabic('مَكْتَبَة'),'مكتبه');
  assert.equal(normalizeArabic('مُسْتَشْفَى'),'مستشفي');
  assert.equal(normalizeArabic('  كِتَابٌ  '),'كتاب');
});
test('exact headword match comes first and says why',()=>{
  const r=searchDictionary(idx,'كِتَاب');
  assert.equal(r[0].entry.id,2); assert.equal(r[0].reason,'exact');
});
test('finds a verb by its present form and a noun by its plural',()=>{
  assert.equal(searchDictionary(idx,'يَمْتَحِنُ')[0].entry.id,0);
  assert.equal(searchDictionary(idx,'أُسُود')[0].entry.id,4);
  assert.equal(searchDictionary(idx,'كتب')[0].entry.id,2);
});
test('strips the article and common prefixes/suffixes when nothing matches',()=>{
  const r=searchDictionary(idx,'الكتاب'); assert.equal(r[0].entry.id,2); assert.equal(r[0].reason,'stem');
  const r2=searchDictionary(idx,'والأسد'); assert.equal(r2[0].entry.id,4);
  const r3=searchDictionary(idx,'كتابهم'); assert.equal(r3[0].entry.id,2);
  assert.equal(r3[0].entry.h,'كِتَاب');
});
test('a headword match outranks a plural/other-form match for the same key',()=>{
  assert.equal(searchDictionary(idx,'كتاب')[0].entry.id,2);
  assert.equal(searchDictionary(idx,'والكتاب')[0].entry.id,2);
});
test('prefix search finds partial words, empty/non-Arabic queries return nothing',()=>{
  const r=searchDictionary(idx,'امت'); assert.ok(r.length>=2);
  assert.deepEqual(searchDictionary(idx,''),[]); assert.deepEqual(searchDictionary(idx,'hello'),[]);
});
test('entriesForLetter groups hamza forms under alef and keeps book order',()=>{
  const a=entriesForLetter(idx,'ا'); assert.deepEqual(a.map(e=>e.id),[0,1,4]);
  assert.equal(letterOf(entries.find(e=>e.id===5)),'ي'); assert.equal(LETTERS.length,28);
});
test('splitArabicTokens separates Arabic words from punctuation and keeps the vowels',()=>{
  const t=splitArabicTokens('يَمْتَحِنُ المُعَلِّمُ، "تَلَامِيذَهُ" ؟');
  const words=t.filter(x=>x.word).map(x=>x.text);
  assert.deepEqual(words,['يَمْتَحِنُ','المُعَلِّمُ','تَلَامِيذَهُ']);
  assert.equal(t.map(x=>x.text).join(''),'يَمْتَحِنُ المُعَلِّمُ، "تَلَامِيذَهُ" ؟');
});
