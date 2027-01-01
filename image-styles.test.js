import test from 'node:test';
import assert from 'node:assert/strict';
import {imageStyleClause, imageIdeaHint, normalizeImageMix, DEFAULT_IMAGE_MIX} from './image-styles.js';

test('default gives exactly the original sticker wording', () => {
  assert.equal(imageStyleClause(undefined), 'Style: minimalist flat sticker illustration, single bold subject centered on a plain white background, vivid simple colors, thick clean outlines, slightly exaggerated for memorability, no text or letters anywhere in the image.');
  assert.deepEqual(normalizeImageMix({}), DEFAULT_IMAGE_MIX);
  assert.match(imageIdeaHint(null), /sticker/);
});
test('one style, and a blend ordered by weight', () => {
  assert.match(imageStyleClause({realistic: 3}), /realistic photographic scene/);
  const b = imageStyleClause({abstract: 1, realistic: 3});
  assert.ok(b.indexOf('realistic photographic') < b.indexOf('abstract symbolic'));
  assert.match(b, /blend/);
  assert.match(imageIdeaHint({abstract: 1, realistic: 3}), /realistic/);
});
test('clamps weights, drops unknown styles, limits the learner note', () => {
  assert.deepEqual(normalizeImageMix({realistic: 9, nope: 3, abstract: 0}), {realistic: 3});
  const c = imageStyleClause({sticker: 3}, 'x'.repeat(500));
  assert.ok(c.length < 600);
  assert.match(imageStyleClause({sticker: 3}, ' warm  colours '), /Extra direction from the learner: warm colours\./);
});
