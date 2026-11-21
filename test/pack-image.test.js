const test = require('node:test');
const assert = require('node:assert');
const { cardImageUrl } = require('../config/pack-image');

test('cardImageUrl uses top-level image_uris', () => {
  assert.strictEqual(cardImageUrl({ image_uris: { normal: 'a' } }), 'a');
});

test('cardImageUrl falls back to the front face of double-faced cards', () => {
  const card = { card_faces: [{ image_uris: { normal: 'front' } }, { image_uris: { normal: 'back' } }] };
  assert.strictEqual(cardImageUrl(card), 'front');
});

test('cardImageUrl returns null when no image exists', () => {
  assert.strictEqual(cardImageUrl({}), null);
});
