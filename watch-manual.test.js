import test from 'node:test';
import assert from 'node:assert/strict';
import {manualWatchRecord,progressSummary,mergeRecords} from './watch-progress.js';
test('a manually logged video counts as listening time at its level',()=>{
  const r=manualWatchRecord({owner:'u',title:'Podcast ep 3',levelId:'b1-mid',minutes:'25',date:'2026-12-20'});
  assert.equal(r.seconds,1500); assert.equal(r.levelId,'b1-mid'); assert.ok(r.days['2026-12-20']);
  const s=progressSummary(mergeRecords([r]),{level:'all',days:null});
  assert.equal(Math.round(s.seconds),1500); assert.equal(s.videos,1); assert.equal(Math.round(s.byLevel['b1-mid'].seconds),1500);
  assert.equal(manualWatchRecord({owner:'u',title:'',minutes:0}).seconds,60);
});
