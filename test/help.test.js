const test = require('node:test');
const assert = require('node:assert');
const {
  buildPages,
  buildComponents,
  parseCustomId,
  HELP_ALIASES,
  HELP_DESCRIPTION,
  MAX_DESCRIPTION,
  invokeHelp,
  handleHelpPage,
} = require('../config/help');

function makeCommands(n) {
  const commands = {};
  // Inserted in reverse so the sorting in buildPages is actually exercised.
  for (let i = n - 1; i >= 0; i--) {
    commands[`cmd${String(i).padStart(2, '0')}`] = { description: `desc ${i}`, invoke: () => {} };
  }
  HELP_ALIASES.forEach(a => { commands[a] = { description: HELP_DESCRIPTION, invoke: () => {} }; });
  return commands;
}

function namesOf(pages) {
  return pages
    .flatMap(p => p.data.description.split('\n'))
    .map(line => /^\*\*!([^*]+)\*\*/.exec(line)[1]);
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
  // 'help' sorts after every cmdNN, so it is the last entry on the final page
  const lastPage = pages[2].data.description.split('\n');
  assert.ok(lastPage[lastPage.length - 1].startsWith('**!help**'));
});

test('buildPages orders entries by command name with help placed by name', () => {
  const commands = {
    zzz: { description: 'z', invoke: () => {} },
    b: { description: 'b', invoke: () => {} },
    a2: { description: 'a2', invoke: () => {} },
    'a-b': { description: 'a-b', invoke: () => {} },
    a: { description: 'a', invoke: () => {} },
  };
  const pages = buildPages(commands, 10);
  assert.deepStrictEqual(namesOf(pages), ['a', 'a-b', 'a2', 'b', 'help', 'zzz']);
});

test('buildPages collapses help aliases into one entry', () => {
  const pages = buildPages(makeCommands(3), 10);
  const text = pages.map(p => p.data.description).join('\n');
  assert.strictEqual(text.split(HELP_DESCRIPTION).length - 1, 1);
  assert.ok(text.includes('**!help**'));
  assert.ok(text.includes('!commands'));
});

test('buildPages truncates long descriptions to MAX_DESCRIPTION', () => {
  const commands = { long: { description: 'x'.repeat(500), invoke: () => {} } };
  const [page] = buildPages(commands, 10);
  const line = page.data.description.split('\n').find(l => l.startsWith('**!long**'));
  assert.ok(line.length <= '**!long**: '.length + MAX_DESCRIPTION);
  assert.ok(line.includes('…'));
});

test('buildPages with no commands still returns one page holding only the help entry', () => {
  const pages = buildPages({}, 10);
  assert.strictEqual(pages.length, 1);
  assert.deepStrictEqual(namesOf(pages), ['help']);
});

test('buildComponents disables Prev on first and Next on last page', () => {
  const first = buildComponents(0, 3, '123').components;
  assert.strictEqual(first[0].data.disabled, true);
  assert.strictEqual(first[1].data.disabled, false);
  const last = buildComponents(2, 3, '123').components;
  assert.strictEqual(last[0].data.disabled, false);
  assert.strictEqual(last[1].data.disabled, true);
});

test('buildComponents disables both buttons when there is a single page', () => {
  const [prev, next] = buildComponents(0, 1, '1').components;
  assert.strictEqual(prev.data.disabled, true);
  assert.strictEqual(next.data.disabled, true);
});

test('buildComponents customIds are unique and round-trip', () => {
  const [prev, next] = buildComponents(1, 3, '123').components;
  assert.notStrictEqual(prev.data.custom_id, next.data.custom_id);
  assert.deepStrictEqual(parseCustomId(prev.data.custom_id), { ownerId: '123', page: 0 });
  assert.deepStrictEqual(parseCustomId(next.data.custom_id), { ownerId: '123', page: 2 });
  assert.strictEqual(parseCustomId('pack_vote_1'), null);
});

test('invokeHelp starts a thread and posts page 1 with buttons', async () => {
  const sent = [];
  const thread = { send: async (p) => sent.push(p) };
  let threadOpts;
  const msg = {
    author: { id: '42' },
    member: { displayName: 'Conor' },
    startThread: async (o) => { threadOpts = o; return thread; },
    reply: async () => { throw new Error('should not reply'); },
  };
  await invokeHelp(msg, makeCommands(24));
  assert.strictEqual(threadOpts.name, 'Help for Conor');
  assert.strictEqual(threadOpts.autoArchiveDuration, 60);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].embeds[0].data.footer.text, 'Page 1/3');
  assert.strictEqual(sent[0].components.length, 1);
});

test('invokeHelp falls back to the author username when member is null', async () => {
  let threadOpts;
  const msg = {
    author: { id: '42', username: 'conor_u' },
    member: null,
    startThread: async (o) => { threadOpts = o; return { send: async () => {} }; },
    reply: async () => { throw new Error('should not reply'); },
  };
  await invokeHelp(msg, makeCommands(3));
  assert.strictEqual(threadOpts.name, 'Help for conor_u');
});

test('invokeHelp replies with a short error when thread creation fails', async () => {
  const replies = [];
  const msg = {
    author: { id: '42' },
    member: null,
    startThread: async () => { throw new Error('nope'); },
    reply: async (t) => replies.push(t),
  };
  await invokeHelp(msg, makeCommands(24));
  assert.strictEqual(replies.length, 1);
  assert.ok(replies[0].length < 200);
});

function makeInteraction(customId, userId) {
  const calls = {};
  return {
    customId,
    user: { id: userId },
    reply: async (p) => { calls.reply = p; },
    update: async (p) => { calls.update = p; },
    calls,
  };
}

test('handleHelpPage rejects non-owners ephemerally', async () => {
  const i = makeInteraction('help_42_1_n', '99');
  await handleHelpPage(i, makeCommands(24));
  assert.strictEqual(i.calls.update, undefined);
  assert.ok(i.calls.reply.content.includes("isn't your help menu"));
  assert.strictEqual(i.calls.reply.ephemeral, true);
});

test('handleHelpPage updates to the requested page for the owner', async () => {
  const i = makeInteraction('help_42_1_n', '42');
  await handleHelpPage(i, makeCommands(24));
  assert.strictEqual(i.calls.update.embeds[0].data.footer.text, 'Page 2/3');
});

test('handleHelpPage clamps out-of-range pages', async () => {
  const i = makeInteraction('help_42_99_n', '42');
  await handleHelpPage(i, makeCommands(24));
  assert.strictEqual(i.calls.update.embeds[0].data.footer.text, 'Page 3/3');
});
