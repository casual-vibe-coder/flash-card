// Vocab Import batching helpers.
// A verb card carries ~8 voweled Arabic fields (~150 tokens). One API reply is capped, so a big
// word list in a single batch got cut off and the tail was silently dropped (a 140-word list
// came back as ~31 cards). These helpers detect a cut-off reply and split the batch so every
// word is read, instead of losing the tail.

// A complete answer is a JSON array, so it ends with "]" (optionally followed by a code fence).
export const vocabLooksTruncated = raw => !/\]\s*(?:```)?\s*$/.test(String(raw ?? '').trim());

const MAX_LIST_LINES = 15;   // pre-split list-like text into batches of this many lines
const SHORT_LINE = 40;       // a "list-like" line (one headword per line)

// Split a text/image batch in two. Returns null when it cannot be split further.
export function splitVocabBatch(b) {
  if (b.type === 'images') {
    if (!b.images || b.images.length < 2) return null;
    const pg = b.pages || [];
    return b.images.map((img, i) => ({ type: 'images', images: [img], pages: pg[i] ? [pg[i]] : pg }));
  }
  const text = String(b.text || '').trim();
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  let a, c;
  if (lines.length > 1) {
    const mid = Math.ceil(lines.length / 2);
    a = lines.slice(0, mid).join('\n'); c = lines.slice(mid).join('\n');
  } else {
    const toks = text.split(/\s+/).filter(Boolean);
    if (toks.length < 2) return null;
    const mid = Math.ceil(toks.length / 2);
    a = toks.slice(0, mid).join(' '); c = toks.slice(mid).join(' ');
  }
  return [{ ...b, type: 'text', text: a }, { ...b, type: 'text', text: c }];
}

// Break an obvious word list (many short lines) into small batches up front so most lists never
// need the retry-by-splitting path.
// A batch that is a plain headword list (many short lines). Used to switch the AI into "every word"
// mode so it doesn't skip basic words / particles the learner deliberately put on the list.
export function isHeadwordList(text) {
  const lines = String(text || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
  return lines.length >= 3 && lines.filter(l => l.length <= SHORT_LINE).length >= lines.length * 0.8;
}

export function presplitListBatches(batches, maxLines = MAX_LIST_LINES) {
  const out = [];
  for (const b of batches) {
    if (b.type !== 'text') { out.push(b); continue; }
    const lines = String(b.text).split(/\n+/).map(l => l.trim()).filter(Boolean);
    const listLike = lines.length > maxLines && lines.filter(l => l.length <= SHORT_LINE).length >= lines.length * 0.8;
    if (!listLike) { out.push(b); continue; }
    for (let i = 0; i < lines.length; i += maxLines) out.push({ ...b, text: lines.slice(i, i + maxLines).join('\n') });
  }
  return out;
}
