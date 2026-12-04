import { useCallback, useEffect, useRef, useState } from 'react'
import { usePublishingClient } from './usePublishingClient'
import { ContentPublisher } from './ContentPublisher'
import { prepareSourceDeck } from './sourceSelection'
import { createSourceReader } from './sourceReader'
import './publishing.css'

export function usePublisherAccess(auth, user) {
  const client = usePublishingClient(auth, import.meta.env.VITE_CONTENT_PUBLISHING_URL, user?.uid ?? '')
  const [state, setState] = useState('checking'), [error, setError] = useState(''), [checked, setChecked] = useState(null)
  const request = useRef(0)
  const check = useCallback(async () => {
    const ticket = ++request.current
    setChecked({ client, user }); setState('checking'); setError('')
    if (!user || !import.meta.env.VITE_CONTENT_PUBLISHING_URL) { setState('unavailable'); return }
    try {
      const access = await client.request({ operation: 'access' })
      if (ticket === request.current) setState(access.project === 'flash-card' && access.capabilities.includes('flashcards') ? 'allowed' : 'denied')
    } catch (e) { if (ticket === request.current) { setState('unverified'); setError(e.message) } }
  }, [client, user])
  useEffect(() => {
    void check()
    const foreground = () => { if (!document.hidden) void check() }
    const offline = () => { request.current++; setState('unverified'); setError('Publishing requires a verified connection.') }
    window.addEventListener('focus', foreground); window.addEventListener('online', foreground); window.addEventListener('offline', offline); document.addEventListener('visibilitychange', foreground)
    return () => { request.current++; window.removeEventListener('focus', foreground); window.removeEventListener('online', foreground); window.removeEventListener('offline', offline); document.removeEventListener('visibilitychange', foreground) }
  }, [check])
  return { client, state: checked?.client === client && checked?.user === user ? state : 'checking', error, check }
}

export function PublisherAccess({ access, user, auth, db, presets, onBack }) {
  const [seed, setSeed] = useState(null), [selected, setSelected] = useState(''), [error, setError] = useState(''), [preparing, setPreparing] = useState(false)
  const [owned, setOwned] = useState([]), [ownedState, setOwnedState] = useState('loading'), [ownedError, setOwnedError] = useState('')
  const [shared, setShared] = useState([]), [sharedState, setSharedState] = useState('idle'), [sharedError, setSharedError] = useState(''), [cursor, setCursor] = useState(null)
  const [opened, setOpened] = useState(false)
  const reader = useRef(null), lifetime = useRef(0), prepareRequest = useRef(0), ownedRequest = useRef(0), presetRequest = useRef(0), lock = useRef(false), initialized = useRef(false)
  const refreshOwned = useCallback(async () => {
    const own = lifetime.current, ticket = ++ownedRequest.current
    setOwnedState('loading'); setOwnedError('')
    try { const result = await reader.current.listOwned(); if (own === lifetime.current && ticket === ownedRequest.current) { setOwned(result); setOwnedState('ready') } }
    catch (e) { if (own === lifetime.current && ticket === ownedRequest.current) { setOwnedState('error'); setOwnedError(e.message) } }
  }, [])
  useEffect(() => {
    reader.current = createSourceReader(auth, db, user.uid); initialized.current = false
    return () => { lifetime.current++; prepareRequest.current++; reader.current?.dispose() }
  }, [auth, db, user.uid])
  useEffect(() => {
    if (access.state === 'allowed') {
      setOpened(true)
      if (!initialized.current) { initialized.current = true; void refreshOwned() }
    } else { prepareRequest.current++; lock.current = false; setPreparing(false) }
  }, [access.state, refreshOwned])
  async function refreshPresets(after) {
    const own = lifetime.current, ticket = ++presetRequest.current
    setSharedState('loading'); setSharedError('')
    try {
      const result = await reader.current.listPresets(after)
      if (own !== lifetime.current || ticket !== presetRequest.current) return
      setShared(previous => after ? [...previous, ...result.items] : result.items); setCursor(result.cursor); setSharedState('ready')
    } catch (e) { if (own === lifetime.current && ticket === presetRequest.current) { setSharedState('error'); setSharedError(e.message) } }
  }
  async function prepare() {
    if (lock.current || access.state !== 'allowed' || !selected) return
    lock.current = true; setPreparing(true); setError('')
    const ticket = ++prepareRequest.current, own = lifetime.current
    try {
      const separator = selected.indexOf(':'), kind = selected.slice(0, separator), id = selected.slice(separator + 1)
      let source
      if (kind === 'owned') source = await reader.current.readOwned(id)
      else if (kind === 'preset') source = await reader.current.readPreset(id)
      else if (kind === 'bundled') { const deck = presets.find(p => p.id === id); if (!deck) throw new Error('This bundled preset is unavailable.'); source = { deck, cards: deck.cards } }
      else throw new Error('Choose a source deck.')
      const content = prepareSourceDeck(source.deck, source.cards)
      if (ticket === prepareRequest.current && own === lifetime.current) setSeed({ key: crypto.randomUUID(), content })
    } catch (e) { if (ticket === prepareRequest.current && own === lifetime.current) setError(e.message) }
    finally { if (ticket === prepareRequest.current && own === lifetime.current) { lock.current = false; setPreparing(false) } }
  }
  return <main className="publishing-workspace source-publisher">
    <button className="pub-button" onClick={onBack}>Back to Settings</button>
    <h1>Shared catalog publishing</h1>
    {access.state !== 'allowed' && <div><p role="status">{access.state === 'checking' ? 'Checking publisher access…' : access.error || 'Publishing is unavailable for this account.'}</p><button className="pub-button" onClick={access.check}>Retry access</button></div>}
    {opened && <div hidden={access.state !== 'allowed'}>
      <section className="pub-panel pub-stack"><h2>Prepare from existing content</h2><p>Choose one owned deck or shared preset. Preparation reads the complete confirmed source; unsaved edits are not included. Review the exact content below before saving or publishing. Private notes, captures, grades, schedules, accounts and private media links are excluded. Upload approved attachments separately; choose a valid Kayfa curriculum unit in the editor.</p>
        <p>Unsupported categories, tables, tags and other learning fields block preparation. Nothing is silently removed. Choose compatible content or create a supported draft manually below.</p>
        <label className="pub-label">Source deck<select className="pub-input" value={selected} onChange={e => { prepareRequest.current++; lock.current = false; setPreparing(false); setError(''); setSelected(e.target.value) }}><option value="">Choose explicitly</option><optgroup label="My owned decks — confirmed">{owned.map(d => <option key={d.id} value={`owned:${d.id}`}>{d.title}</option>)}</optgroup><optgroup label="Central shared presets — loaded pages">{shared.map(d => <option key={d.id} value={`preset:${d.id}`}>{d.title}</option>)}</optgroup><optgroup label="Bundled presets — this app version">{presets.map(d => <option key={d.id} value={`bundled:${d.id}`}>{d.title}</option>)}</optgroup></select></label>
        {ownedState === 'loading' && <p role="status">Loading confirmed owned decks…</p>}{ownedState === 'ready' && !owned.length && <p>No owned decks saved yet.</p>}{ownedError && <p role="alert">{ownedError}</p>}
        <button className="pub-button" disabled={ownedState === 'loading'} onClick={() => void refreshOwned()}>{ownedState === 'error' ? 'Retry owned decks' : 'Reload owned decks'}</button>
        {sharedState === 'loading' && <p role="status">Loading shared presets…</p>}{sharedState === 'ready' && !shared.length && <p>No central shared presets.</p>}{sharedError && <p role="alert">{sharedError} The list may be incomplete.</p>}
        {sharedState !== 'idle' && <p>{shared.length} central presets loaded{cursor || sharedState === 'error' || sharedState === 'loading' ? ' — more may be available.' : ' — all pages loaded.'}</p>}
        <button className="pub-button" disabled={sharedState === 'loading'} onClick={() => void refreshPresets()}>{sharedState === 'error' ? 'Retry central presets' : 'Load or reload central presets'}</button>
        {cursor && <button className="pub-button" disabled={sharedState === 'loading'} onClick={() => void refreshPresets(cursor)}>Load more central presets</button>}
        {error && <p role="alert">{error}</p>}{preparing && <p role="status">Reading and validating the complete source…</p>}
        <button type="button" className="pub-button" disabled={!selected || preparing} onClick={() => void prepare()}>{error ? 'Retry source preparation' : 'Prepare a private shared-catalog draft'}</button>
      </section>
      <ContentPublisher key={`${user.uid}:${seed?.key ?? 'catalog'}`} client={access.client} ownerKey={`flash-card:${user.uid}`} kind="flashcards" initialContent={seed?.content} />
    </div>}
  </main>
}
