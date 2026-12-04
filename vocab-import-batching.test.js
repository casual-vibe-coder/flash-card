import test from 'node:test';
import assert from 'node:assert/strict';
import {vocabLooksTruncated,splitVocabBatch,presplitListBatches} from './vocab-import-batching.js';
test('a reply cut off mid-card is flagged; a complete array is not',()=>{
 assert.equal(vocabLooksTruncated('[{"wordType":"verb","english":"to go","arabicBase":"ذَهَبَ","forms":{"past":"ذَهَ'),true);
 assert.equal(vocabLooksTruncated('[{"a":1},{"b":2}]'),false);
 assert.equal(vocabLooksTruncated('```json\n[{"a":1}]\n```'),false);
});
test('a 140-word list is pre-split into small batches with every word kept exactly once',()=>{
 const words=Array.from({length:140},(_,i)=>`كَلِمَة${i}`);
 const out=presplitListBatches([{type:'text',text:words.join('\n'),pages:[]}]);
 assert(out.length>=10);assert(out.every(b=>b.text.split('\n').length<=15));
 assert.deepEqual(out.flatMap(b=>b.text.split('\n')),words);
});
test('prose and short lists are left alone; truncated batches split in two without losing text',()=>{
 const prose={type:'text',text:'جُمْلَة طَوِيلَة '.repeat(200),pages:[]};
 assert.equal(presplitListBatches([prose]).length,1);
 const halves=splitVocabBatch({type:'text',text:'أ\nب\nج\nد\nه',pages:[]});
 assert.equal(halves.length,2);assert.equal(halves.map(h=>h.text).join('\n'),'أ\nب\nج\nد\nه');
 const single=splitVocabBatch({type:'text',text:'a b c d',pages:[]});assert.equal(single.length,2);
 assert.equal(splitVocabBatch({type:'text',text:'كَلِمَة',pages:[]}),null);
 const imgs=splitVocabBatch({type:'images',images:['i1','i2'],pages:[{page:1},{page:2}]});
 assert.equal(imgs.length,2);assert.equal(imgs[1].images[0],'i2');assert.equal(imgs[1].pages[0].page,2);
 assert.equal(splitVocabBatch({type:'images',images:['i1'],pages:[]}),null);
});
