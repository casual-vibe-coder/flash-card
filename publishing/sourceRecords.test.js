import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmedData, ownedDecks, ownedSource } from './sourceRecords.ts'
const snap = (value, metadata = {}) => ({ exists: () => value !== null, data: () => value, metadata: { fromCache: false, hasPendingWrites: false, ...metadata } })
test('cached, pending and failed source reads never become confirmed empty content', () => {
  for (const value of [null, { decks: [] }]) for (const metadata of [{ fromCache: true }, { hasPendingWrites: true }]) assert.throws(() => confirmedData(snap(value, metadata)), /not confirmed/)
  assert.equal(confirmedData(snap(null)), null)
  assert.deepEqual(ownedDecks(confirmedData(snap({}))), [])
})
test('current nested deck metadata wins; tombstones cannot revive legacy decks', () => {
  const profile = { 'decksById.a': { title: 'Flat' }, decks: [{ id: 'a', title: 'Old' }, { id: 'b', title: 'Deleted' }], decksById: { a: { id: 'a', title: 'Current' }, b: null } }
  assert.deepEqual(ownedDecks(profile), [{ id: 'a', title: 'Current' }])
  assert.throws(() => ownedSource(profile, { cards: [] }, 'b'), /no longer available/)
})
test('missing card documents are not empty; only confirmed historical cards may substitute', () => {
  const profile = { decksById: { a: { title: 'A' } } }
  assert.throws(() => ownedSource(profile, null, 'a'), /complete cards/)
  assert.throws(() => ownedSource(profile, {}, 'a'), /complete cards/)
  assert.deepEqual(ownedSource(profile, { cards: [] }, 'a').cards, [])
  const historical = { ...profile, cardStates: { a: [{ id: 'legacy' }] } }
  assert.equal(ownedSource(historical, null, 'a').cards[0].id, 'legacy')
  assert.deepEqual(ownedSource(historical, { cards: [] }, 'a').cards, [])
  assert.throws(() => ownedSource(historical, { cards: null }, 'a'), /complete cards/)
})
test('malformed lists are rejected as a whole', () => {
  for (const data of [{ decks: {} }, { decks: [null] }, { decksById: [] }, { decksById: { a: { id: 'other', title: 'A' } } }, { decksById: { a: { title: 5 } } }]) assert.throws(() => ownedDecks(data))
})
test('literal prototype-like deck IDs remain complete records', () => {
  const data = JSON.parse('{"decksById":{"__proto__":{"title":"Literal ID"},"constructor":{"title":"Another ID"}}}')
  assert.deepEqual(ownedDecks(data), [{ id: '__proto__', title: 'Literal ID' }, { id: 'constructor', title: 'Another ID' }])
})
