const RARITY_ORDER = ['mythic', 'rare', 'uncommon', 'common'];
const WILDCARD_WEIGHTS = [['common', 60], ['uncommon', 27], ['rare', 11], ['mythic', 2]];
const MYTHIC_CHANCE = 1 / 7;

const isBasic = card => /Basic Land/.test(card.type_line ?? '');

function poolsByRarity(cards) {
  const pools = { common: [], uncommon: [], rare: [], mythic: [] };
  for (const card of cards) {
    if (!isBasic(card)) pools[card.rarity]?.push(card);
  }
  return pools;
}

function canBuildBooster(cards) {
  const pools = poolsByRarity(cards);
  return pools.common.length >= 10
    && pools.uncommon.length >= 3
    && pools.rare.length + pools.mythic.length >= 1;
}

function buildPlayBooster(cards, rng = Math.random) {
  const pools = poolsByRarity(cards);
  const basics = cards.filter(isBasic);
  const used = new Set();

  // Draw one unused card of `rarity`, falling back to lower rarities if exhausted.
  function draw(rarity) {
    for (let i = RARITY_ORDER.indexOf(rarity); i < RARITY_ORDER.length; i++) {
      const available = pools[RARITY_ORDER[i]].filter(c => !used.has(c.id));
      if (available.length) {
        const card = available[Math.floor(rng() * available.length)];
        used.add(card.id);
        return card;
      }
    }
    return null;
  }

  function drawWildcard() {
    const roll = rng() * 100;
    let acc = 0;
    for (const [rarity, weight] of WILDCARD_WEIGHTS) {
      acc += weight;
      if (roll < acc) return draw(rarity);
    }
    return draw('common');
  }

  function drawBasic() {
    if (!basics.length) return draw('common');
    return basics[Math.floor(rng() * basics.length)];
  }

  const pack = [];
  for (let i = 0; i < 7; i++) pack.push(draw('common'));
  for (let i = 0; i < 3; i++) pack.push(draw('uncommon'));
  pack.push(draw(pools.mythic.length && rng() < MYTHIC_CHANCE ? 'mythic' : 'rare'));
  pack.push(drawWildcard());
  pack.push(drawWildcard());
  pack.push(drawBasic());
  return pack.filter(Boolean);
}

module.exports = { buildPlayBooster, canBuildBooster };
