// Looks for the optional mnemonic image. Pick one, or blend several (same idea as the writing-style blend).
// The religious rule (no eyes, no faces) is NOT here: it is added after the style in every request and cannot be turned off.
export const IMAGE_STYLES = [
  { id: 'sticker',   label: 'Sticker',        blurb: 'Bold flat icon on white (the original look)',
    look: 'minimalist flat sticker illustration, single bold subject centered on a plain white background, vivid simple colors, thick clean outlines, slightly exaggerated for memorability',
    idea: 'Think simple sticker-style flashcard art, not a busy scene.' },
  { id: 'abstract',  label: 'Abstract',       blurb: 'Shapes and colour that suggest the meaning',
    look: 'abstract symbolic artwork: bold shapes, color fields and flowing forms that evoke the meaning through metaphor, with no literal people',
    idea: 'Think of an abstract, metaphorical composition of shapes and colour that evokes the meaning (no literal people).' },
  { id: 'realistic', label: 'Realistic scene', blurb: 'Photo-like situation, people only from behind',
    look: 'realistic photographic scene with natural lighting and shallow depth of field that shows the situation clearly; any people appear only from behind, cropped at the shoulders, or as distant silhouettes',
    idea: 'Describe one concrete, realistic real-world scene that shows the situation, photographed naturally, with any people seen only from behind or far away.' },
  { id: 'avatar',    label: 'Avatar',         blurb: 'Stylised figure from behind or as a silhouette',
    look: 'stylised character illustration of a person seen from behind or as a smooth featureless silhouette, acting out the meaning, simple clean shapes',
    idea: 'Describe a stylised figure, seen from behind or as a silhouette, acting out the meaning.' },
  { id: 'watercolor', label: 'Storybook',     blurb: 'Soft watercolour scene, warm palette',
    look: 'soft watercolor storybook illustration with a warm palette and gentle textures',
    idea: 'Describe one gentle storybook scene that shows the meaning.' },
  { id: 'sketch',    label: 'Ink sketch',     blurb: 'Line drawing with one accent colour',
    look: 'clean black ink line drawing on white paper with a single accent color',
    idea: 'Describe one simple line-drawing subject that shows the meaning.' },
];
export const WEIGHT_LABELS = ['Off', 'Light', 'Medium', 'Strong'];
export const DEFAULT_IMAGE_MIX = { sticker: 3 };
export const styleOf = id => IMAGE_STYLES.find(s => s.id === id);

// weights 0..3 per style id; unknown ids dropped; nothing active = the default (sticker)
export function normalizeImageMix(mix) {
  const out = {};
  for (const s of IMAGE_STYLES) { const w = Math.round(Number(mix?.[s.id])); if (w > 0) out[s.id] = Math.min(3, w); }
  return Object.keys(out).length ? out : { ...DEFAULT_IMAGE_MIX };
}
const ranked = mix => { const m = normalizeImageMix(mix); return IMAGE_STYLES.filter(s => m[s.id]).map(s => ({ ...s, w: m[s.id] })).sort((a, b) => b.w - a.w); };
const HOW = ['', 'with a hint of', 'with clear touches of', 'strongly'];

// The "Style: …" sentence sent with every image request. The default gives exactly the original wording.
export function imageStyleClause(mix, extra = '') {
  const r = ranked(mix);
  let look;
  if (r.length === 1) look = r[0].look;
  else look = 'a blend of these looks. Mainly ' + r[0].look + '; ' + r.slice(1).map(s => HOW[s.w] + ' ' + s.look).join('; ');
  const note = String(extra || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  return `Style: ${look}, no text or letters anywhere in the image.` + (note ? ` Extra direction from the learner: ${note}.` : '');
}
// One line for the sentence-generation prompt so the image IDEA matches the chosen look.
export const imageIdeaHint = mix => ranked(mix)[0].idea;
