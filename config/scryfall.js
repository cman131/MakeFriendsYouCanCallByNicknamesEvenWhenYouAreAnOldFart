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
          return reject(new Error(`Scryfall ${res.statusCode}: ${body.slice(0, 200)}`));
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

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let cache = { code: null, cards: [] }; // only the most recent set is kept

async function getBoosterCards(setCode) {
  if (cache.code === setCode) return cache.cards;
  const cards = [];
  let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`e:${setCode} is:booster`)}&unique=prints`;
  while (url) {
    const page = await fetchJson(url);
    cards.push(...page.data);
    url = page.has_more ? page.next_page : null;
    if (url) await sleep(PAGE_DELAY_MS);
  }
  cache = { code: setCode, cards };
  return cards;
}

module.exports = { fetchJson, selectLatestSets, getLatestSets, getBoosterCards };
