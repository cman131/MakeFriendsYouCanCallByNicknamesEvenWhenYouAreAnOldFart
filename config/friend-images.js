const https = require('node:https');

const FOLDER_ID ='1KkUDuj4hXliqx3pcksw6Zv1NAM8i3RgO';
const FOLDER_URL = `https://drive.google.com/embeddedfolderview?id=${FOLDER_ID}`;
const IMAGE_EXTENSION = /\.(jpe?g|png|gif)$/i;

/**
 * Pull [{ id, name }] out of Drive's embedded folder view, keeping only
 * images Discord can render (HEIC and everything else is dropped).
 */
function parseFolderHtml(html) {
  const files = [];
  // Each file is a <div class="flip-entry" id="entry-<fileId>"> ... flip-entry-title">name<
  for (const chunk of html.split('<div class="flip-entry"').slice(1)) {
    const idMatch = chunk.match(/id="entry-([^"]+)"/);
    const nameMatch = chunk.match(/class="flip-entry-title">([^<]*)</);
    if (!idMatch || !nameMatch) continue;
    const name = nameMatch[1];
    if (IMAGE_EXTENSION.test(name)) files.push({ id: idMatch[1], name });
  }
  return files;
}

const CACHE_TTL_MS = 60 * 60 * 1000;
const IMAGE_URL_BASE = 'https://lh3.googleusercontent.com/d/';
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Minimal fetch-alike (resolves { ok, status, text() }) built on Node's https module.
 *
 * We don't use the global fetch: the `r2` dependency replaces it with node-fetch v2,
 * which fails with "Premature close" on gzipped responses on newer Node versions.
 * https.get sends no Accept-Encoding header, so Drive replies uncompressed.
 */
function httpsGetText(url, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      const { statusCode, headers } = res;
      if (statusCode >= 300 && statusCode < 400 && headers.location && redirectsLeft > 0) {
        res.resume();
        resolve(httpsGetText(new URL(headers.location, url).href, redirectsLeft - 1));
        return;
      }
      res.setEncoding('utf8');
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('error', reject);
      res.on('end', () => resolve({
        ok: statusCode >= 200 && statusCode < 300,
        status: statusCode,
        text: async () => body,
      }));
    });
    req.setTimeout(REQUEST_TIMEOUT_MS, () => req.destroy(new Error('Drive folder request timed out')));
    req.on('error', reject);
  });
}

/**
 * Factory so tests can inject fetch, the clock and randomness.
 * The URL list is cached for an hour; if a refresh fails (or the page no
 * longer parses) the last good list is served instead.
 */
function createFriendImageSource({
  fetchFn = httpsGetText,
  now = Date.now,
  random = Math.random,
  logError = console.error,
} = {}) {
  let cache = null; // { urls, fetchedAt }

  async function getUrls() {
    if (cache && now() - cache.fetchedAt < CACHE_TTL_MS) return cache.urls;
    try {
      const res = await fetchFn(FOLDER_URL);
      if (!res.ok) throw new Error(`Drive folder request failed with HTTP ${res.status}`);
      const files = parseFolderHtml(await res.text());
      if (files.length === 0) throw new Error('No images found in Drive folder page');
      cache = { urls: files.map((f) => IMAGE_URL_BASE + f.id), fetchedAt: now() };
      return cache.urls;
    } catch (err) {
      if (cache) {
        logError('Friend image refresh failed, using stale cache:', err);
        return cache.urls;
      }
      throw err;
    }
  }

  async function pickRandom(count = 1) {
    const urls = await getUrls();
    return Array.from({ length: count }, () => urls[Math.floor(random() * urls.length)]);
  }

  return { getUrls, pickRandom };
}

const defaultSource = createFriendImageSource();

module.exports = {
  FOLDER_URL,
  parseFolderHtml,
  createFriendImageSource,
  pickRandomFriendImages: (count) => defaultSource.pickRandom(count),
};
