const test = require('node:test');
const assert = require('node:assert');
const { buildPages, buildComponents, parseCustomId, HELP_ALIASES } = require('../config/help');

function makeCommands(n) {
  const commands = {};
  for (let i = 0; i < n; i++) {
    commands[`cmd${String(i).padStart(2, '0')}`] = { description: `desc ${i}`, invoke: () => {} };
  }
  HELP_ALIASES.forEach(a => { commands[a] = { description: 'Get the list of commands available.', invoke: () => {} }; });
  return commands;
}

test('buildPages sorts, paginates by 10, and shows page footer', () => {
  const pages = buildPages(makeCommands(24), 10);
  // 24 commands + 1 collapsed help entry = 25 entries -> 3 pages
  assert.strictEqual(pages.length, 3);
  assert.strictEqual(pages[0].data.footer.text, 'Page 1/3');
  assert.strictEqual(pages[2].data.footer.text, 'Page 3/3');
  const lines = pages[0].data.description.split('\n');
  assert.strictEqual(lines.length, 10);
  assert.ok(lines[0].startsWith('**!cmd00**'));
});

test('buildPages collapses help aliases into one entry', () => {
  const pages = buildPages(makeCommands(3), 10);
  const text = pages.map(p => p.data.description).join('\n');
  assert.strictEqual((text.match(/Get the list of commands available/g) || []).length, 1);
  assert.ok(text.includes('**!help**'));
  assert.ok(text.includes('!commands'));
});

test('buildPages truncates long descriptions', () => {
  const commands = { long: { description: 'x'.repeat(500), invoke: () => {} } };
  const [page] = buildPages(commands, 10);
  const line = page.data.description.split('\n').find(l => l.startsWith('**!long**'));
  assert.ok(line.length < 260);
  assert.ok(line.includes('…'));
});

test('buildPages always returns at least one page', () => {
  assert.strictEqual(buildPages({}, 10).length, 1);
});

test('buildComponents disables Prev on first and Next on last page', () => {
  const first = buildComponents(0, 3, '123').components;
  assert.strictEqual(first[0].data.disabled, true);
  assert.strictEqual(first[1].data.disabled, false);
  const last = buildComponents(2, 3, '123').components;
  assert.strictEqual(last[0].data.disabled, false);
  assert.strictEqual(last[1].data.disabled, true);
});

test('buildComponents customIds are unique and round-trip', () => {
  const [prev, next] = buildComponents(1, 3, '123').components;
  assert.notStrictEqual(prev.data.custom_id, next.data.custom_id);
  assert.deepStrictEqual(parseCustomId(prev.data.custom_id), { ownerId: '123', page: 0 });
  assert.deepStrictEqual(parseCustomId(next.data.custom_id), { ownerId: '123', page: 2 });
  assert.strictEqual(parseCustomId('pack_vote_1'), null);
});
