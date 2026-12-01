// Grammar import helpers: sciences (nahw / sarf / balagha), lesson tags, and structure detection
// for long PDFs (so a card can be tagged "Balagha · Lesson 7" without the user doing it by hand).

export const SCIENCES = ['nahw', 'sarf', 'balagha'];
export const SCIENCE_LABEL = { nahw: 'نحو Nahw', sarf: 'صرف Sarf', balagha: 'بلاغة Balagha', other: 'Other' };
export const SCIENCE_AR = { nahw: 'نحو', sarf: 'صرف', balagha: 'بلاغة' };
const strip = s => String(s || '').replace(/[ـً-ٰٟ]/g, '');

// Map anything a model / user might write to one of the sciences ('other' if unknown).
export function normalizeScience(v) {
  const s = strip(v).trim().toLowerCase();
  if (!s) return 'other';
  if (/^(nahw|nahu|nahwu|naḥw|syntax|grammar syntax)|^(ال)?نحو/.test(s)) return 'nahw';
  if (/^(sarf|saraf|sarfu|ṣarf|morpholog)|^(ال)?صرف/.test(s)) return 'sarf';
  if (/^(balagha|balaghah|balaaghah|balāgha|rhetoric|bayan|bayaan|maani|ma'ani|badi|badee)|^(ال)?بلاغ|^علم (ال)?(بيان|معاني|بديع)/.test(s)) return 'balagha';
  return 'other';
}

export const cleanTag = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);

const SCIENCE_HEADING = [
  [/^(?:علم\s+)?(?:ال)?نحو(?![؀-ۿ\w])|^(?:nahw|nahu|syntax)\b/i, 'nahw'],
  [/^(?:علم\s+)?(?:ال)?صرف(?![؀-ۿ\w])|^(?:sarf|saraf|morphology)\b/i, 'sarf'],
  [/^(?:علم\s+)?(?:ال)?(?:بلاغة|بيان|معاني|بديع)(?![؀-ۿ\w])|^(?:balagha|balaghah|rhetoric)\b/i, 'balagha'],
];
const LESSON_RE = [
  /(?:^|\s)((?:ال)?درس\s+[^\n:|.،]{1,25})/,                                  // الدرس الأول / درس 7
  /\b((?:lesson|unit|chapter|level|week)\s*\d+[^\n:|]{0,25})/i,               // Lesson 7 ...
];
// Scan a page's text for headings. A heading is a SHORT line that starts with a science name or
// carries a lesson marker. Returns only what was found on this page; use carryStructure to roll forward.
export function detectStructure(text) {
  const found = {};
  const lines = String(text || '').split(/\n+/).map(l => strip(l).trim()).filter(Boolean);
  // PDF text often arrives as one long line — also look at the first 160 chars as a pseudo-heading.
  const heads = lines.length > 1 ? lines.filter(l => l.length <= 70) : [lines[0]?.slice(0, 160) || ''];
  for (const l of heads) {
    for (const [re, sci] of SCIENCE_HEADING) if (re.test(l)) found.science = sci;
    for (const re of LESSON_RE) { const m = l.match(re); if (m) found.lesson = cleanTag(m[1]); }
  }
  return found;
}
// Sticky structure across pages: a new heading replaces the old; otherwise the previous one carries on.
export function carryStructure(prev, pageText) {
  const d = detectStructure(pageText);
  return { science: d.science || prev?.science || '', lesson: d.lesson || prev?.lesson || '', section: prev?.section || '' };
}
// Instruction block appended to the prompt so the model keeps its place across batches.
export function structureHint(ctx, defaults = {}) {
  const parts = [];
  if (defaults.science && defaults.science !== 'auto') parts.push(`The learner says ALL of this material is ${defaults.science.toUpperCase()}.`);
  else if (ctx?.science) parts.push(`The preceding pages were in the science "${ctx.science}" — unless this text shows a new science heading, keep using it.`);
  const lesson = ctx?.lesson || defaults.lesson;
  if (lesson) parts.push(`The current lesson tag is "${lesson}" — use it for every concept unless this text shows a new lesson heading.`);
  return parts.join(' ');
}
// Final tags on a card: explicit default science overrides the model; lesson falls back to the default.
export function applyDefaults(card, defaults = {}) {
  const science = defaults.science && defaults.science !== 'auto' ? defaults.science : normalizeScience(card.grammarScience);
  return { ...card, grammarScience: science, lesson: cleanTag(card.lesson) || cleanTag(defaults.lesson), section: cleanTag(card.section) };
}
// Group cards into one deck per science (for "split into Nahw / Sarf / Balagha decks").
export function groupByScience(cards) {
  const g = {};
  for (const c of cards) (g[c.grammarScience in SCIENCE_LABEL ? c.grammarScience : 'other'] ||= []).push(c);
  return g;
}

// Firestore rejects arrays nested directly in arrays, so tables are STORED with each row as {cells:[...]}
// and normalizeTables turns them back into plain arrays for the UI.
export function tablesForStorage(raw) {
  return normalizeTables(raw).map(t => ({ ...t, rows: t.rows.map(cells => ({ cells })) }));
}
// ── Tables (sarf conjugation / pattern tables etc.) ──────────────────────────────────────────────
// A card may carry up to 4 small tables: {title, headers:[...], rows:[[...],...]}. Cell text is kept as-is.
const cell = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
export function normalizeTables(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const headers = Array.isArray(t.headers) ? t.headers.map(cell).slice(0, 8) : [];
    const rows = (Array.isArray(t.rows) ? t.rows : []).map(r => (r && !Array.isArray(r) && Array.isArray(r.cells)) ? r.cells : r).filter(Array.isArray).map(r => r.map(cell).slice(0, 8)).filter(r => r.some(Boolean)).slice(0, 30);
    if (!rows.length) continue;
    out.push({ title: cell(t.title), headers, rows });
    if (out.length >= 4) break;
  }
  return out;
}
// Plain-text form used by the card editor and the import files:
//   # Title            (optional line)
//   Header | Header
//   cell | cell        (rows)
//   <blank line between tables>
export function tablesToText(tables) {
  return normalizeTables(tables).map(t => [t.title ? `# ${t.title}` : null, t.headers.length ? t.headers.join(' | ') : null, ...t.rows.map(r => r.join(' | '))].filter(x => x !== null).join('\n')).join('\n\n');
}
export function textToTables(text) {
  const blocks = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const out = [];
  for (const b of blocks) {
    const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
    let title = '';
    if (lines[0]?.startsWith('#')) title = lines.shift().replace(/^#+\s*/, '');
    const cells = lines.map(l => l.split('|').map(cell));
    if (!cells.length) continue;
    // first row is the header row when there are at least 2 rows
    const headers = cells.length > 1 ? cells[0] : [];
    out.push({ title, headers, rows: cells.length > 1 ? cells.slice(1) : cells });
  }
  return normalizeTables(out);
}
