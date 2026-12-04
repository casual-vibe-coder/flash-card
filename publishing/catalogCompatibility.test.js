import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import * as source from './catalogContract.ts'
import { prepareSourceDeck } from './sourceSelection.ts'

test('source wire projection matches the current Kayfa reader, including limits and failures', { skip: !process.env.KAYFA_CHECKOUT && 'Set KAYFA_CHECKOUT to run the cross-app contract check.' }, async () => {
  const kayfa = await import(pathToFileURL(resolve(process.env.KAYFA_CHECKOUT, 'functions/src/lib/flashcardCatalogContract.ts')))
  for (const key of ['MAX_REVISION_CARDS', 'MAX_REVISION_BYTES', 'CATALOG_SCHEMA_VERSION']) assert.equal(source[key], kayfa[key])
  const base = { id: 'a', wordType: 'noun', arabicBase: 'كِتَابٌ', english: 'book', forms: { plural: 'كُتُبٌ' } }
  const valid = [base, { ...base, english: 'x'.repeat(3000), forms: { historic: '' }, examples: [{ ar: 'هَذَا كِتَابٌ', en: 'This is a book.' }] }, { ...base, wordType: 'grammar', arabicBase: '', grammarScience: 'sarf', grammar: { explanation: 'Rule', examples: [] } }, { ...base, media: [{ kind: 'image', path: 'publishedFlashcardMedia/image.png' }] }]
  for (const card of valid) assert.deepEqual(source.parseCardContent(card), kayfa.parseCardContent(card))
  const draft = prepareSourceDeck({ title: 'Books' }, [base], () => 'published')
  assert.deepEqual(kayfa.parseCardContent(draft.cards[0]), draft.cards[0])
  for (const bad of [{ ...base, english: 'x'.repeat(3001) }, { ...base, id: '../x' }, { ...base, grammarScience: 'balagha' }, { ...base, media: [{ kind: 'image', path: 'https://private/token' }] }, { ...base, forms: { bad: 1 } }]) {
    assert.throws(() => source.parseCardContent(bad)); assert.throws(() => kayfa.parseCardContent(bad))
  }
  const metadata = { schemaVersion: 1, status: 'published', revisionId: 'r1', title: 'Books', deckType: 'vocabulary', cardCount: 1, publishedAt: 1 }
  const deck = kayfa.parsePublishedDeck('deck', metadata)
  assert.deepEqual(source.parsePublishedDeck('deck', metadata), deck)
  const revision = { schemaVersion: 1, complete: true, revisionId: 'r1', cards: [base] }
  assert.deepEqual(source.parsePublishedRevision(deck, revision), kayfa.parsePublishedRevision(deck, revision))
  for (const bad of [{ ...revision, complete: false }, { ...revision, revisionId: 'r2' }, { ...revision, cards: [] }]) {
    assert.throws(() => source.parsePublishedRevision(deck, bad)); assert.throws(() => kayfa.parsePublishedRevision(deck, bad))
  }
})
