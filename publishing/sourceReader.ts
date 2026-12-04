import { onAuthStateChanged, type Auth } from 'firebase/auth'
import { collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, startAfter, type Firestore } from 'firebase/firestore'
import { confirmedData, ownedDecks, ownedSource, type SourceDeck } from './sourceRecords.ts'

export function createSourceReader(auth: Auth, db: Firestore, expectedUid: string) {
  let epoch = 0, disposed = false, current = auth.currentUser
  const unsubscribe = onAuthStateChanged(auth, user => { if (user !== current) { current = user; epoch++ } })
  const checkId = (id: string) => { if (!id || id.includes('/') || id.length > 1500) throw new Error('Choose a valid source deck.') }
  async function owned<T>(work: (uid: string) => Promise<T>) {
    const owner = auth.currentUser, ticket = epoch
    const check = () => { if (!owner || disposed || owner.uid !== expectedUid || auth.currentUser !== owner || ticket !== epoch) throw new DOMException('The source read no longer belongs to this account.', 'AbortError') }
    check()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([work(owner!.uid), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('The source read timed out. Retry source.')), 30000) })])
      check(); return result
    } finally { clearTimeout(timer) }
  }
  return {
    listOwned: () => owned(async uid => ownedDecks(confirmedData(await getDocFromServer(doc(db, 'users', uid))))),
    listPresets: (cursor?: string) => owned(async () => {
      if (cursor) checkId(cursor)
      const snap = await getDocsFromServer(query(collection(db, 'preset_decks'), orderBy(documentId()), ...(cursor ? [startAfter(cursor)] : []), limit(50)))
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) throw new Error('Shared presets are not confirmed yet. Retry source.')
      const items = snap.docs.map(d => {
        const data = confirmedData(d)
        if (typeof data?.title !== 'string') throw new Error('A shared preset is malformed. No partial page was used.')
        return { id: d.id, title: data.title }
      })
      return { items, cursor: items.length === 50 ? items.at(-1)!.id : null }
    }),
    readOwned: (id: string) => owned(uid => {
      checkId(id)
      return runTransaction(db, async tx => {
        const profile = await tx.get(doc(db, 'users', uid))
        const cards = await tx.get(doc(db, 'users', uid, 'deckCards', id))
        return ownedSource(confirmedData(profile), confirmedData(cards), id)
      })
    }),
    readPreset: (id: string) => owned(async () => {
      checkId(id)
      const data = confirmedData(await getDocFromServer(doc(db, 'preset_decks', id)))
      if (!data || !Array.isArray(data.cards)) throw new Error('The complete shared preset is unavailable. Retry source or choose another deck.')
      return { deck: { ...data, id } as SourceDeck, cards: data.cards }
    }),
    dispose: () => { disposed = true; epoch++; unsubscribe() },
  }
}
