const https = require('https');
const sharp = require('sharp');

const CARD_W = 244;
const CARD_H = 340;
const GAP = 8;
const COLUMNS = 5;
const BACKGROUND = '#1e1f22';

function cardImageUrl(card) {
  return card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal ?? null;
}

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'DatBotDoh/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        fetchBuffer(res.headers.location).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Image fetch ${res.statusCode}: ${url}`));
      }
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

async function renderPackImage(cards) {
  const tiles = await Promise.all(cards.map(async (card) => {
    const url = cardImageUrl(card);
    if (!url) throw new Error(`No image for ${card.name}`);
    return sharp(await fetchBuffer(url)).resize(CARD_W, CARD_H).png().toBuffer();
  }));

  const rows = Math.ceil(cards.length / COLUMNS);
  const width = COLUMNS * CARD_W + (COLUMNS + 1) * GAP;
  const height = rows * CARD_H + (rows + 1) * GAP;

  return sharp({ create: { width, height, channels: 3, background: BACKGROUND } })
    .composite(tiles.map((input, i) => ({
      input,
      left: GAP + (i % COLUMNS) * (CARD_W + GAP),
      top: GAP + Math.floor(i / COLUMNS) * (CARD_H + GAP),
    })))
    .png()
    .toBuffer();
}

module.exports = { cardImageUrl, renderPackImage };
