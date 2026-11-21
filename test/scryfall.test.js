const test = require('node:test');
const assert = require('node:assert');
const { selectLatestSets } = require('../config/scryfall');

const sets = [
  { code: 'old', set_type: 'expansion', released_at: '2026-01-01', digital: false },
  { code: 'new', set_type: 'draft_innovation', released_at: '2026-10-01', digital: false },
  { code: 'future', set_type: 'expansion', released_at: '2027-01-01', digital: false },
  { code: 'cmdr', set_type: 'commander', released_at: '2026-11-01', digital: false },
  { code: 'arena', set_type: 'expansion', released_at: '2026-11-10', digital: true },
  { code: 'core', set_type: 'core', released_at: '2026-06-01', digital: false },
];

test('selectLatestSets keeps eligible released sets, newest first', () => {
  const result = selectLatestSets(sets, '2026-11-21').map(s => s.code);
  assert.deepStrictEqual(result, ['new', 'core', 'old']);
});
