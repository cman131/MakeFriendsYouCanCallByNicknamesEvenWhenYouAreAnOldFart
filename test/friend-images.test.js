const test = require('node:test');
const assert = require('node:assert');
const { parseFolderHtml } = require('../config/friend-images');

// Shaped like Drive's embeddedfolderview output (trimmed down).
function entry(id, name) {
  return `<div class="flip-entry" id="entry-${id}" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/file/d/${id}/view?usp=drive_web"><div class="flip-entry-title">${name}</div></a></div></div>`;
}

const FIXTURE = `<html><body><div class="flip-entries">${[
  entry('id-jpg', 'a.jpg'),
  entry('id-heic', 'b.HEIC'),
  entry('id-png', 'c.png'),
  entry('id-upper', 'd.PNG'),
  entry('id-jpeg', 'e.jpeg'),
  entry('id-gif', 'f-ANIMATION.gif'),
  entry('id-doc', 'notes.txt'),
  entry('id_with-dash_', 'g.jpg'),
].join('')}</div></body></html>`;

test('parseFolderHtml keeps only jpg/jpeg/png/gif entries, case-insensitively', () => {
  const ids = parseFolderHtml(FIXTURE).map((f) => f.id);
  assert.deepStrictEqual(ids, ['id-jpg', 'id-png', 'id-upper', 'id-jpeg', 'id-gif', 'id_with-dash_']);
});

test('parseFolderHtml returns names alongside ids', () => {
  assert.deepStrictEqual(parseFolderHtml(FIXTURE)[0], { id: 'id-jpg', name: 'a.jpg' });
});

test('parseFolderHtml returns an empty list for unrecognised HTML', () => {
  assert.deepStrictEqual(parseFolderHtml('<html>nope</html>'), []);
});
