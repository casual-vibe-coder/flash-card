import test from 'node:test';
import assert from 'node:assert/strict';
import {pickWords, learnedPool, cardTime, normFocus} from './content-focus.js';
import {smartWordPool} from './practice-words.js';

const mk = (n, extra = {}) => Array.from({length: n}, (_, i) => ({id: 'c' + (1700000000000 + i * 1000), arabicBase: 'w' + i, status: i < 10 ? 'known' : 'new', ...extra}));

test('cardTime reads createdAt or the timestamp in the id', () => {
  assert.equal(cardTime({createdAt: 5}), 5);
  assert.equal(cardTime({id: 'c1700000000123-4'}), 1700000000123);
  assert.equal(cardTime({}), 0);
});
test('blended picks any cards; recent picks only the newest', () => {
  const cards = mk(100);
  const recent = pickWords(cards, 10, 'recent', () => 0.5);
  assert.equal(recent.length, 10);
  assert.ok(recent.every(c => cardTime(c) >= cardTime(cards[85])), 'all from the newest 15');
  assert.equal(pickWords(cards, 10, 'blended').length, 10);
  assert.equal(pickWords(cards, 500, 'recent').length, 100);
});
test('learnedPool: blended = known/weak; recent also includes unreviewed new words, not grammar', () => {
  const st = {d1: [...mk(20), {id: 'g1', wordType: 'grammar', arabicBase: 'x', status: 'new'}]};
  assert.equal(learnedPool(st, 'blended').length, 10);
  assert.equal(learnedPool(st, 'recent').length, 20);
});
test('auto practice pool: recent focus includes words not met yet', () => {
  const decks = [{id: 'd1'}];
  const st = {d1: mk(30)};
  assert.equal(smartWordPool(decks, st, 10, 'blended').count, 10);
  assert.equal(smartWordPool(decks, st, 10, 'recent').count, 30);
  assert.equal(normFocus('x'), 'blended');
});
