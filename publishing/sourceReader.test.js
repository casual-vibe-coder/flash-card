import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

// Run with --experimental-test-module-mocks; no SDK or network is used here.
test('confirmed source reads own their account, request and complete document', { skip: !process.execArgv.includes('--experimental-test-module-mocks') && 'Enable Node module mocks for source-reader ownership cases.' }, async () => {
  let listener, nextRead, seen = [], page = []
  const user = { uid: 'a' }, auth = { currentUser: user }
  const snapshot = value => ({ exists: () => value !== null, data: () => value, metadata: { fromCache: false, hasPendingWrites: false } })
  mock.module('firebase/auth', { namedExports: { onAuthStateChanged: (_, callback) => { listener = callback; return () => { listener = null } } } })
  mock.module('firebase/firestore', { namedExports: {
    doc: (_, ...parts) => parts.join('/'), collection: (_, ...parts) => parts.join('/'), documentId: () => 'documentId', orderBy: x => ['order', x], limit: x => ['limit', x], startAfter: x => ['after', x], query: (...args) => args,
    getDocFromServer: async path => { seen.push(path); return nextRead(path) },
    getDocsFromServer: async args => { seen.push(args); return { docs: page, metadata: { fromCache: false, hasPendingWrites: false } } },
    runTransaction: async (_, fn) => fn({ get: async path => { seen.push(path); return nextRead(path) } }),
  } })
  const { createSourceReader } = await import('./sourceReader.ts')
  let reader = createSourceReader(auth, {}, 'a')
  nextRead = path => snapshot(path.endsWith('/deckCards/d') ? { cards: [{ id: 'c' }] } : { decksById: { d: { title: 'Confirmed' } } })
  assert.equal((await reader.readOwned('d')).cards[0].id, 'c')
  assert.deepEqual(seen, ['users/a', 'users/a/deckCards/d'])
  nextRead = () => { throw new Error('offline') }
  await assert.rejects(reader.listOwned(), /offline/)
  nextRead = () => snapshot({})
  assert.deepEqual(await reader.listOwned(), [])
  await assert.rejects(reader.readOwned('../other'), /valid source/)
  page = Array.from({ length: 50 }, (_, i) => ({ ...snapshot({ title: `Preset ${i}` }), id: `p${i}` }))
  assert.equal((await reader.listPresets()).cursor, 'p49')
  page = []
  assert.deepEqual(await reader.listPresets('p49'), { items: [], cursor: null })
  assert.ok(seen.at(-1).some(x => Array.isArray(x) && x[0] === 'after' && x[1] === 'p49'))
  let release
  nextRead = () => new Promise(resolve => { release = resolve })
  const old = reader.listOwned()
  auth.currentUser = { uid: 'b' }; listener(auth.currentUser)
  auth.currentUser = user; listener(user)
  release(snapshot({ decks: [{ id: 'old', title: 'Old account lifetime' }] }))
  await assert.rejects(old, e => e.name === 'AbortError')
  const pending = reader.listOwned(); reader.dispose(); release(snapshot({}))
  await assert.rejects(pending, e => e.name === 'AbortError')
  reader = createSourceReader(auth, {}, 'b')
  await assert.rejects(reader.listOwned(), e => e.name === 'AbortError')
  reader.dispose(); mock.restoreAll()
})
