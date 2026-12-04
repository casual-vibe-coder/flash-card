import { MAX_REVISION_BYTES, MAX_REVISION_CARDS, parseCardContent } from './catalogContract.ts'
import type { FlashcardDraft } from './types'

const supportedTypes = new Set(['noun', 'verb', 'adjective', 'other', 'grammar'])
const contentKeys = new Set(['wordType', 'arabicBase', 'english', 'forms', 'grammarScience', 'examples', 'grammar'])
// Deliberately excluded personal state, captures and private attachment references.
const privateKeys = new Set(['id', 'owner', 'uid', 'userId', 'accountId', 'notes', 'personalNotes', 'captures', 'source', 'surface', 'watchContext', 'status', 'createdAt', 'updatedAt', 'lastReviewed', 'lastReviewedAt', 'reviewedAt', 'nextReview', 'nextReviewAt', 'reviewHistory', 'grades', 'schedule', 'pinnedNew', 'poolGraduated', 'weakForms', 'lastAidForm', 'imageUrl', 'audioUrl', 'media', 'lookupConfidence', 'isManual'])
const hasContent = (v: unknown): boolean => v != null && v !== false && v !== '' && (!Array.isArray(v) || v.length > 0) && (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > 0)
const unsupported = (record: Record<string, unknown>, allowed: Set<string>) => Object.keys(record).filter(key => !allowed.has(key) && hasContent(record[key]))

/** Whole-selection validation: no dropped cards, inferred categories or lost learning fields. */
export function prepareSourceDeck(deck: Record<string, unknown>, cards: unknown[], id = () => crypto.randomUUID()): FlashcardDraft {
  if (typeof deck.title !== 'string' || !deck.title.trim() || deck.title.length > 300 || !Array.isArray(cards) || cards.length > MAX_REVISION_CARDS) throw new Error('Select a named deck with at most 2,000 cards. Nothing was copied.')
  const deckType = deck.deckType ?? 'vocabulary' // Historical vocabulary decks have no deckType.
  if (!['vocabulary', 'grammar'].includes(String(deckType))) throw new Error(`This deck category (${String(deckType)}) is not supported by Kayfa’s catalog. Choose a compatible deck or create a supported draft manually.`)
  for (const key of ['lesson', 'section', 'tables', 'lessonTags']) if (hasContent(deck[key])) throw new Error(`This deck contains ${key}, which Kayfa’s catalog cannot preserve yet. Nothing was copied.`)
  const identities = new Set<string>()
  const projected = cards.map((raw, index) => {
    const prefix = `Card ${index + 1}`
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${prefix} is invalid. Nothing was copied.`)
    const c = raw as Record<string, unknown>
    if (c.id !== undefined) {
      if (typeof c.id !== 'string' || !c.id || identities.has(c.id)) throw new Error(`${prefix} has a missing or duplicate source identity. Nothing was copied.`)
      identities.add(c.id)
    }
    if (!supportedTypes.has(String(c.wordType))) throw new Error(`${prefix}: category ${String(c.wordType ?? 'missing')} is not supported. Nothing was copied; choose a compatible deck or prepare a supported draft manually.`)
    if (c.grammarScience !== undefined && !['nahw', 'sarf', 'other'].includes(String(c.grammarScience))) throw new Error(`${prefix}: grammar category ${String(c.grammarScience)} cannot be preserved yet. Nothing was copied.`)
    const omitted = unsupported(c, new Set([...contentKeys, ...privateKeys, ...Object.keys(c).filter(k => /^srs[A-Z]|^fsrs[A-Z]/.test(k))]))
    if (omitted.length) throw new Error(`${prefix}: ${omitted.join(', ')} cannot be preserved by the current catalog. Nothing was copied. Choose a compatible deck or prepare a supported draft manually.`)
    if (c.grammar && typeof c.grammar === 'object') {
      const missing = unsupported(c.grammar as Record<string, unknown>, new Set(['explanation', 'examples']))
      if (missing.length) throw new Error(`${prefix}: grammar ${missing.join(', ')} cannot be preserved yet. Nothing was copied.`)
    }
    const g = c.grammar as Record<string, unknown> | undefined
    for (const list of [c.examples, g?.examples]) if (Array.isArray(list)) for (const e of list) {
      if (e && typeof e === 'object' && unsupported(e, new Set(['ar', 'en'])).length) throw new Error(`${prefix}: an example has unsupported learning fields. Nothing was copied.`)
    }
    try {
      const examples = (v: unknown) => Array.isArray(v) ? v.map(e => ({ ...e, ...(typeof e.en === 'string' && !e.en.trim() ? { en: undefined } : {}) })) : v
      return parseCardContent({ id: id(), wordType: c.wordType, arabicBase: c.arabicBase ?? '', english: c.english, forms: c.forms ?? {}, ...(c.grammarScience === undefined ? {} : { grammarScience: c.grammarScience }), ...(c.examples === undefined ? {} : { examples: examples(c.examples) }), ...(g === undefined ? {} : { grammar: { explanation: g.explanation, examples: examples(g.examples) } }) })
    } catch { throw new Error(`${prefix} has invalid Arabic, meaning, forms or examples. Correct it before preparing a shared draft; nothing was omitted.`) }
  })
  const result: FlashcardDraft = { title: deck.title, deckType: deckType as FlashcardDraft['deckType'], cards: projected }
  for (const [key, max] of [['description', 3000], ['level', 128]] as const) if (deck[key] !== undefined && deck[key] !== '') {
    if (typeof deck[key] !== 'string' || (deck[key] as string).length > max) throw new Error(`The deck ${key} is invalid. Nothing was copied.`)
    result[key] = deck[key] as string
  }
  if (new TextEncoder().encode(JSON.stringify(result)).length > MAX_REVISION_BYTES - 4096) throw new Error('This deck is too large for the catalog. Split it before preparing a draft; nothing was omitted.')
  return result
}
