const test = require('node:test');
const assert = require('node:assert');
const { parseFolderHtml, createFriendImageSource } = require('../config/friend-images');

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

const HOUR = 60 * 60 * 1000;
const URL_PREFIX = 'https://lh3.googleusercontent.com/d/';

function makeSource({ responses, random = () => 0 }) {
  let clock = 0;
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  const source = createFriendImageSource({ fetchFn, now: () => clock, random, logError: () => {} });
  return { source, calls, advance: (ms) => { clock += ms; } };
}

const ok = (html) => ({ ok: true, text: async () => html });
const bad = () => ({ ok: false, status: 500, text: async () => '' });

test('getUrls builds lh3 image URLs from the folder', async () => {
  const { source, calls } = makeSource({ responses: [ok(FIXTURE)] });
  const urls = await source.getUrls();
  assert.strictEqual(urls[0], `${URL_PREFIX}id-jpg`);
  assert.strictEqual(urls.length, 6);
  assert.strictEqual(calls.length, 1);
});

test('getUrls reuses the cache within the TTL and refetches after it', async () => {
  const { source, calls, advance } = makeSource({ responses: [ok(FIXTURE), ok(FIXTURE)] });
  await source.getUrls();
  advance(HOUR - 1);
  await source.getUrls();
  assert.strictEqual(calls.length, 1);
  advance(2);
  await source.getUrls();
  assert.strictEqual(calls.length, 2);
});

test('a failed refresh serves the stale cache', async () => {
  const { source, advance } = makeSource({ responses: [ok(FIXTURE), bad()] });
  const first = await source.getUrls();
  advance(HOUR + 1);
  assert.deepStrictEqual(await source.getUrls(), first);
});

test('a refresh that parses to zero images serves the stale cache', async () => {
  const { source, advance } = makeSource({ responses: [ok(FIXTURE), ok('<html>changed</html>')] });
  const first = await source.getUrls();
  advance(HOUR + 1);
  assert.deepStrictEqual(await source.getUrls(), first);
});

test('a failed fetch with a cold cache throws', async () => {
  const { source } = makeSource({ responses: [new Error('network down')] });
  await assert.rejects(() => source.getUrls(), /network down/);
});

test('a bad HTTP status with a cold cache throws', async () => {
  const { source } = makeSource({ responses: [bad()] });
  await assert.rejects(() => source.getUrls(), /500/);
});

test('pickRandom returns the requested number of URLs using the injected random', async () => {
  const { source, calls } = makeSource({ responses: [ok(FIXTURE)], random: () => 0.999 });
  const picked = await source.pickRandom(3);
  assert.deepStrictEqual(picked, Array(3).fill(`${URL_PREFIX}id_with-dash_`));
  assert.strictEqual(calls.length, 1); // one fetch no matter how many pictures
});
