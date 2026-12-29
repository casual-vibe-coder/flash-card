// "Content focus" setting: which of your words generated sentences / passages / conversations lean on.
//   blended (default): a fresh random mix of the words you know, as before.
//   recent: lean on the newest words you added (even ones you haven't reviewed yet), so they don't get lost.
export const FOCUS_BLENDED = 'blended', FOCUS_RECENT = 'recent';
export const normFocus = f => (f === FOCUS_RECENT ? FOCUS_RECENT : FOCUS_BLENDED);

// When a card was added. Cards made by the app carry createdAt or a timestamp inside their id (c1735…).
export const cardTime = c => Number(c?.createdAt) || Number(String(c?.id || '').replace(/\D/g, '').slice(0, 13)) || 0;

const shuffle = (a, rand) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

// Pick up to n cards. blended = random (the old behaviour). recent = the newest ones, shuffled inside a
// window a little bigger than n so each generation still varies a bit.
export function pickWords(cards, n, focus = FOCUS_BLENDED, rand = Math.random) {
  const list = [...(cards || [])];
  if (normFocus(focus) !== FOCUS_RECENT) return shuffle(list, rand).slice(0, n);
  const newest = list.sort((a, b) => cardTime(b) - cardTime(a)).slice(0, Math.max(n, Math.ceil(n * 1.5)));
  return shuffle(newest, rand).slice(0, n);
}

// The "words you already have" pool that sentences may draw on. Blended = known/weak only (as before).
// Recent = every vocabulary card, so words you added but haven't reviewed yet can still be used.
export function learnedPool(cardStates, focus = FOCUS_BLENDED) {
  const all = Object.values(cardStates || {}).flat();
  if (normFocus(focus) !== FOCUS_RECENT) return all.filter(c => c.status === 'known' || c.status === 'weak');
  return all.filter(c => c.wordType !== 'grammar' && c.arabicBase);
}

// The word list as it goes into a prompt. In recent mode it tells the AI these are the newest words and to prefer them.
export function sampleText(cards, focus = FOCUS_BLENDED) {
  const t = (cards || []).map(c => c.arabicBase).join('، ');
  if (!t || normFocus(focus) !== FOCUS_RECENT) return t;
  return t + ' (these are the learner\'s NEWEST words, listed newest-ish first: use as many of them as fit naturally, and prefer them over older words, but never force an unnatural sentence)';
}
