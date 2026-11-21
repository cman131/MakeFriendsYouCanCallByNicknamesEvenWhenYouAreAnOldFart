const test = require('node:test');
const assert = require('node:assert');
const { buildPlayBooster, canBuildBooster } = require('../config/booster');

function seeded(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function makePool({ commons = 20, uncommons = 10, rares = 8, mythics = 3, basics = 2 } = {}) {
  const cards = [];
  let n = 0;
  const add = (rarity, type_line, count) => {
    for (let i = 0; i < count; i++) {
      n++;
      cards.push({ id: `${rarity}-${n}`, name: `${rarity} ${n}`, rarity, type_line });
    }
  };
  add('common', 'Creature — Test', commons);
  add('uncommon', 'Instant', uncommons);
  add('rare', 'Sorcery', rares);
  add('mythic', 'Planeswalker — Test', mythics);
  add('common', 'Basic Land — Forest', basics);
  return cards;
}

const isBasic = c => c.type_line.includes('Basic Land');

test('builds 14 unique cards with the expected slot rarities', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const pack = buildPlayBooster(makePool(), seeded(seed));
    assert.strictEqual(pack.length, 14);
    assert.strictEqual(new Set(pack.map(c => c.id)).size, 14);
    pack.slice(0, 7).forEach(c => assert.strictEqual(c.rarity, 'common'));
    pack.slice(0, 7).forEach(c => assert.ok(!isBasic(c)));
    pack.slice(7, 10).forEach(c => assert.strictEqual(c.rarity, 'uncommon'));
    assert.ok(['rare', 'mythic'].includes(pack[10].rarity));
    assert.ok(!isBasic(pack[11]) && !isBasic(pack[12]));
    assert.ok(isBasic(pack[13]));
  }
});

test('rare slot is mythic only on the 1-in-7 roll', () => {
  assert.strictEqual(buildPlayBooster(makePool(), () => 0)[10].rarity, 'mythic');
  assert.strictEqual(buildPlayBooster(makePool(), () => 0.99)[10].rarity, 'rare');
});

test('sets without mythics always give a rare in the rare slot', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const pack = buildPlayBooster(makePool({ mythics: 0 }), seeded(seed));
    assert.strictEqual(pack[10].rarity, 'rare');
  }
});

test('sets without basics get an extra non-basic common in the land slot', () => {
  const pack = buildPlayBooster(makePool({ basics: 0 }), seeded(7));
  assert.strictEqual(pack.length, 14);
  assert.strictEqual(pack[13].rarity, 'common');
  assert.ok(!isBasic(pack[13]));
  assert.strictEqual(new Set(pack.map(c => c.id)).size, 14);
});

test('canBuildBooster requires 10 commons, 3 uncommons and a rare/mythic', () => {
  assert.strictEqual(canBuildBooster(makePool()), true);
  assert.strictEqual(canBuildBooster(makePool({ commons: 9 })), false);
  assert.strictEqual(canBuildBooster(makePool({ uncommons: 2 })), false);
  assert.strictEqual(canBuildBooster(makePool({ rares: 0, mythics: 0 })), false);
  assert.strictEqual(canBuildBooster([]), false);
});
