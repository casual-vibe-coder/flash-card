// Bulk import of Quran verses / hadith as manual cards.
// Accepts (a) a simple labelled text format (blocks separated by a line of --- or blank lines) or (b) JSON.
//   TYPE: quran | hadith | dua          (optional: guessed from the reference when missing)
//   REFERENCE: Al-Baqarah 2:255   (optional)
//   FRONT: <Arabic text>          (required; may span lines)
//   BACK: <English translation>   (optional)
//   NOTES: <optional>
//   SOURCE: Level 5 · Lessons 3–4 (optional, where it appeared in class)
// The text is kept EXACTLY as written (only the surrounding whitespace of each field is trimmed).

export const QURAN = 'quran_verse', HADITH = 'hadith', DUA = 'dua';
const FIELDS = ['TYPE', 'REFERENCE', 'FRONT', 'BACK', 'NOTES', 'SOURCE'];
const ALIASES = { REF: 'REFERENCE', ARABIC: 'FRONT', TEXT: 'FRONT', TRANSLATION: 'BACK', ENGLISH: 'BACK', NOTE: 'NOTES', LESSON: 'SOURCE', FROM: 'SOURCE', KIND: 'TYPE' };

export function normalizeType(v) {
  const s = String(v || '').toLowerCase().replace(/[^a-z؀-ۿ]/g, '');
  if (!s) return '';
  if (/^(quran|qur|quranverse|quranic|verse|ayah|ayat|ayaa?|آية|ايه|قرآن|قران)/.test(s)) return QURAN;
  if (/^(hadith|hadeeth|sunnah|حديث|hadis)/.test(s)) return HADITH;
  if (/^(dua|duaa|dhikr|zikr|adhkar|supplication|invocation|دعاء|دعا|ادعية|أدعية|ذكر|اذكار|أذكار)/.test(s)) return DUA;
  return '';
}
// Guess the type when TYPE is missing: a surah:ayah reference or surah name => Quran; a hadith book / narrator => hadith.
export function guessType({ reference = '', front = '' } = {}) {
  const r = String(reference);
  if (/\b\d{1,3}\s*[:：]\s*\d{1,3}/.test(r) || /^(surah|sura|سورة)/i.test(r.trim())) return QURAN;
  if (/hisn|dua|du'a|supplication|adhkar|dhikr|حصن المسلم|دعاء|أذكار/i.test(r)) return DUA;
  if (/bukhari|muslim|tirmidhi|abu dawud|abu daud|nasa'?i|ibn majah|ahmad|muwatta|riyad|nawawi|arba'?in|hadith|رواه|البخاري|مسلم|الترمذي|أبو داود|النسائي|ابن ماجه/i.test(r)) return HADITH;
  if (/^[\s«"“]*(قال رسول الله|عن\s+\S+\s+رضي الله|قَالَ رَسُولُ|قَالَ النَّبِيُّ|عَنْ\s+\S+\s+رَضِيَ)/.test(String(front))) return HADITH;
  if (/[﴿﴾]/.test(String(front))) return QURAN;
  return '';
}
function parseBlock(block) {
  const rec = {}; let cur = null;
  for (const raw of block.split('\n')) {
    const m = raw.match(/^\s*([A-Za-z]+)\s*[:：]\s?(.*)$/);
    const key = m && (FIELDS.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : ALIASES[m[1].toUpperCase()]);
    if (key) { cur = key; rec[cur] = m[2]; }
    else if (cur) rec[cur] += '\n' + raw;
  }
  return rec;
}
export function parseScriptureText(text) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  const warnings = [];
  if (!src) return { items: [], warnings: ['Nothing to import.'] };
  let recs = [];
  if (/^[\[{]/.test(src)) {
    try {
      const j = JSON.parse(src); const arr = Array.isArray(j) ? j : (j.items || j.cards || [j]);
      recs = arr.map(o => ({ TYPE: o.type ?? o.cardType, REFERENCE: o.reference ?? o.ref, FRONT: o.front ?? o.arabic ?? o.text, BACK: o.back ?? o.translation ?? o.english, NOTES: o.notes, SOURCE: o.source ?? o.lesson }));
    } catch (e) { warnings.push('That looks like JSON but could not be read: ' + e.message); }
  }
  if (!recs.length && !warnings.length) {
    // split into blocks: a "---" line, or a blank line followed by a TYPE:/FRONT: label
    const blocks = src.split(/\n\s*-{3,}\s*\n|\n\s*\n(?=\s*(?:TYPE|FRONT|REFERENCE|REF|ARABIC)\s*[:：])/i).map(b => b.trim()).filter(Boolean);
    recs = blocks.map(parseBlock);
    if (recs.length === 1 && !recs[0].FRONT) {
      // Plain list fallback: one verse/hadith per blank-line-separated paragraph
      recs = src.split(/\n\s*\n/).map(p => ({ FRONT: p.trim() })).filter(r => r.FRONT);
      warnings.push('No labels found — treated each paragraph as the Arabic text. Set the type for each card below.');
    }
  }
  const items = [];
  recs.forEach((r, i) => {
    const front = String(r.FRONT ?? '').trim();
    if (!front) { warnings.push(`Entry ${i + 1} has no FRONT text and was skipped.`); return; }
    const reference = String(r.REFERENCE ?? '').trim();
    const declared = normalizeType(r.TYPE);
    const cardType = declared || guessType({ reference, front });
    items.push({ cardType, typeGuessed: !declared, front, back: String(r.BACK ?? '').trim(), reference, notes: String(r.NOTES ?? '').trim(), source: String(r.SOURCE ?? '').trim() });
  });
  return { items, warnings };
}
export const SCRIPTURE_TEMPLATE = `TYPE: quran
REFERENCE: Al-Ikhlas 112:1
FRONT: قُلْ هُوَ اللَّهُ أَحَدٌ
BACK: Say: He is Allah, the One.
SOURCE: Level 5 · Lessons 3–4
---
TYPE: hadith
REFERENCE: Sahih al-Bukhari 1
FRONT: إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ
BACK: Actions are only by intentions.
`;
