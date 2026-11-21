const https = require('https');

const HEADERS = { 'User-Agent': 'DatBotDoh/1.0', 'Accept': 'application/json' };
const ELIGIBLE_SET_TYPES = new Set(['expansion', 'core', 'draft_innovation']);
const PAGE_DELAY_MS = 100;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: HEADERS }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        fetchJson(res.headers.location).then(resolve, reject);
        return;
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode !== 200) {
          const err = new Error(`Scryfall ${res.statusCode}: ${body.slice(0, 200)}`);
          err.statusCode = res.statusCode;
          return reject(err);
        }
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

// today: 'YYYY-MM-DD'. Scryfall released_at is also 'YYYY-MM-DD', so string compare works.
function selectLatestSets(sets, today) {
  return sets
    .filter(s => ELIGIBLE_SET_TYPES.has(s.set_type) && !s.digital && s.released_at <= today)
    .sort((a, b) => b.released_at.localeCompare(a.released_at));
}

async function getLatestSets() {
  const { data } = await fetchJson('https://api.scryfall.com/sets');
  return selectLatestSets(data, new Date().toISOString().slice(0, 10));
}

// Scryfall only sets `booster: true` once a set's collation is known; brand-new sets
// have it false everywhere. Use the flag when present, otherwise the whole set.
function selectBoosterPool(cards) {
  const flagged = cards.filter(c => c.booster);
  return flagged.length ? flagged : cards;
}

const sleep = ms =>new Promise(resolve => setTimeout(resolve, ms));
let cache = { code: null, cards: [] }; // only the most recent set is kept

async function getBoosterCards(setCode) {
  if (cache.code === setCode) return cache.cards;
  const cards = [];
  // unique=cards: one print per card, so alt-art/borderless variants can't duplicate a card in a pack
  let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`e:${setCode}`)}&unique=cards`;
  while (url) {
    let page;
    try {
      page = await fetchJson(url);
    } catch (e) {
      if (e.statusCode === 404) break; // Scryfall 404s when a search matches no cards
      throw e;
    }
    cards.push(...page.data);
    url = page.has_more ? page.next_page : null;
    if (url) await sleep(PAGE_DELAY_MS);
  }
  const pool = selectBoosterPool(cards);
  cache = { code: setCode, cards: pool };
  return pool;
}

module.exports = { fetchJson, selectLatestSets, selectBoosterPool, getLatestSets, getBoosterCards };
