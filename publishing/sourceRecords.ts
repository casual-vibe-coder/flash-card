export type SourceDeck = Record<string, unknown> & { id: string; title: string }
type Snapshot = { exists(): boolean; data(): Record<string, unknown>; metadata: { fromCache: boolean; hasPendingWrites: boolean } }
export function confirmedData(snapshot: Snapshot): Record<string, unknown> | null {
  if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) throw new Error('Source content is not confirmed yet. Wait for saving and reconnect, then Retry source.')
  return snapshot.exists() ? snapshot.data() : null
}
/** Historical source precedence, without normalization/migration writes. */
export function ownedDecks(data: Record<string, unknown> | null): SourceDeck[] {
  if (!data) return []
  const merged: Record<string, unknown> = Object.create(null)
  for (const [key, value] of Object.entries(data)) if (key.startsWith('decksById.')) merged[key.slice(10)] = value
  if (data.decks !== undefined && !Array.isArray(data.decks)) throw new Error('The owned-deck list is malformed. Retry source; no partial list was used.')
  for (const d of (data.decks as SourceDeck[] | undefined) ?? []) {
    if (!d || typeof d.id !== 'string') throw new Error('An owned deck has no identity. No partial list was used.')
    merged[d.id] = d
  }
  if (data.decksById !== undefined) {
    if (!data.decksById || typeof data.decksById !== 'object' || Array.isArray(data.decksById)) throw new Error('The owned-deck list is malformed. Retry source.')
    Object.assign(merged, data.decksById)
  }
  return Object.entries(merged).filter(([, value]) => value !== null).map(([id, value]) => {
    const d = value as SourceDeck
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.title !== 'string' || (d.id !== undefined && d.id !== id)) throw new Error('An owned deck is malformed. No partial list was used.')
    return { ...d, id }
  })
}
export function ownedSource(data: Record<string, unknown> | null, deckData: Record<string, unknown> | null, id: string) {
  const deck = ownedDecks(data).find(d => d.id === id)
  if (!deck) throw new Error('This owned deck is no longer available. Reload sources or choose another deck.')
  const legacy = data?.cardStates as Record<string, unknown> | undefined
  const cards = deckData !== null ? deckData.cards : legacy?.[id]
  if (!Array.isArray(cards)) throw new Error('The complete cards for this deck could not be confirmed. Retry source; missing data is not an empty deck.')
  return { deck, cards }
}
