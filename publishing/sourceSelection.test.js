import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepareSourceDeck } from './sourceSelection.ts'
const card = { id: 'private-card', wordType: 'noun', arabicBase: 'كِتَابٌ', english: 'book', forms: { plural: 'كُتُبٌ' }, examples: [{ ar: 'هَذَا كِتَابٌ', en: 'This is a book.' }] }
test('explicit source preparation copies permitted content only, with stable newly assigned identities', () => {
  let n = 0
  const input = { ...card, owner: 'private', notes: 'private', status: 'known', captures: ['private'], srsReps: 99, imageUrl: 'https://private/?token=private' }
  const draft = prepareSourceDeck({ title: 'Books', uid: 'private', unitId: 'unverified-source-unit' }, [input], () => `public-${++n}`)
  assert.deepEqual(draft.cards[0], { ...card, id: 'public-1' })
  assert.equal(draft.unitId, undefined)
  assert.doesNotMatch(JSON.stringify(draft), /private|srsReps|known|imageUrl/)
  assert.equal(input.srsReps, 99)
  const reordered = { ...draft, cards: [...draft.cards].reverse() }; assert.equal(reordered.cards[0].id, 'public-1')
})
test('bundled presets without IDs receive IDs once without mutation', () => {
  const preset = { title: 'Preset', cards: [{ ...card, id: undefined }] }
  const draft = prepareSourceDeck(preset, preset.cards, () => 'stable')
  assert.equal(draft.cards[0].id, 'stable'); assert.equal(preset.cards[0].id, undefined)
})
test('grammar classification/explanation/examples are preserved', () => {
  const grammar = { wordType: 'grammar', arabicBase: '', english: 'Nouns', forms: {}, grammarScience: 'nahw', grammar: { explanation: 'A rule', examples: [{ ar: 'كِتَابٌ' }] } }
  assert.deepEqual(prepareSourceDeck({ title: 'Grammar', deckType: 'grammar' }, [grammar], () => 'g').cards[0], { ...grammar, id: 'g' })
})
test('invalid cards and capacity failures are explicit, with no partial omission', () => {
  assert.throws(() => prepareSourceDeck({ title: 'Books' }, [card, { ...card, english: 3 }]), /Card 2/)
  assert.throws(() => prepareSourceDeck({ title: 'Books' }, Array(2001).fill(card)), /2,000/)
  assert.throws(() => prepareSourceDeck({ title: '' }, [card]), /named deck/)
})
test('new learning content blocks the entire selection, with its card and field named', () => {
  for (const [field, value] of Object.entries({ lesson: 'Lesson 1', section: 'Rules', root: 'كتب', gender: 'masculine', otherMeanings: ['volume'], immersionDef: { text: 'definition' }, aidByForm: { base: { example: 'text' } }, futureLearningField: 'keep me' })) {
    assert.throws(() => prepareSourceDeck({ title: 'Books' }, [card, { ...card, id: 'second', [field]: value }]), e => e.message.includes('Card 2') && e.message.includes(field) && e.message.includes('Nothing was copied'))
  }
  assert.throws(() => prepareSourceDeck({ title: 'Grammar', deckType: 'grammar' }, [{ wordType: 'grammar', english: 'A rule', forms: {}, grammar: { explanation: 'Rule', examples: [], tables: [{ title: 'Table', rows: [['a']] }] } }]), /Card 1: grammar tables/)
  assert.throws(() => prepareSourceDeck({ title: 'Grammar' }, [{ ...card, grammarScience: 'balagha' }]), /balagha/)
  for (const wordType of ['manual', 'quran', 'hadith', 'dua', undefined]) assert.throws(() => prepareSourceDeck({ title: 'Cards' }, [{ ...card, wordType }]), /category/)
  assert.throws(() => prepareSourceDeck({ title: 'Scripture', deckType: 'scripture' }, [card]), /deck category/)
})
test('empty optional tags/tables do not block supported grammar, and unavailable translations stay absent', () => {
  const grammar = { wordType: 'grammar', english: 'Nouns', arabicBase: '', forms: {}, grammarScience: 'nahw', lesson: '', section: '', grammar: { explanation: 'Rule', examples: [{ ar: 'كِتَابٌ', en: '' }], tables: [] } }
  const result = prepareSourceDeck({ title: 'Grammar', deckType: 'grammar' }, [grammar], () => 'g')
  assert.deepEqual(result.cards[0].grammar, { explanation: 'Rule', examples: [{ ar: 'كِتَابٌ' }] })
})
test('source duplicates, oversized aggregate content and unsupported nested examples cannot truncate', () => {
  assert.throws(() => prepareSourceDeck({ title: 'Books' }, [card, card]), /duplicate source identity/)
  assert.throws(() => prepareSourceDeck({ title: 'Books' }, [{ ...card, examples: [{ ar: 'كِتَابٌ', explanation: 'Must not disappear' }] }]), /unsupported learning fields/)
  const big = Array.from({ length: 300 }, (_, i) => ({ ...card, id: `c${i}`, english: 'x'.repeat(3000) }))
  assert.throws(() => prepareSourceDeck({ title: 'Large' }, big), /too large/)
})
