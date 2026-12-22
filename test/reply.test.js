const test = require('node:test');
const assert = require('node:assert');
const { replyWithMessages } = require('../config/reply');

function makeMsg({ failThread = false } = {}) {
  const log = { replies: [], channelSends: [], threadSends: [], threadOpts: null };
  const thread = { send: async (t) => log.threadSends.push(t) };
  const msg = {
    reply: async (t) => log.replies.push(t),
    channel: { send: async (t) => log.channelSends.push(t) },
    startThread: async (opts) => {
      if (failThread) throw new Error('no threads here');
      log.threadOpts = opts;
      return thread;
    },
  };
  return { msg, log };
}

test('a single string is sent as a plain reply', async () => {
  const { msg, log } = makeMsg();
  await replyWithMessages(msg, 'hello');
  assert.deepStrictEqual(log.replies, ['hello']);
  assert.strictEqual(log.threadOpts, null);
  assert.deepStrictEqual(log.threadSends, []);
});

test('an array with one message is sent as a plain reply', async () => {
  const { msg, log } = makeMsg();
  await replyWithMessages(msg, ['only']);
  assert.deepStrictEqual(log.replies, ['only']);
  assert.strictEqual(log.threadOpts, null);
});

test('multiple messages are sent in order inside a thread', async () => {
  const { msg, log } = makeMsg();
  await replyWithMessages(msg, ['one', 'two', 'three'], { threadName: 'Eevee copypasta' });
  assert.deepStrictEqual(log.threadSends, ['one', 'two', 'three']);
  assert.deepStrictEqual(log.replies, []);
  assert.deepStrictEqual(log.channelSends, []);
  assert.strictEqual(log.threadOpts.name, 'Eevee copypasta');
  assert.strictEqual(log.threadOpts.autoArchiveDuration, 60);
});

test('thread name defaults and is capped at 100 characters', async () => {
  const a = makeMsg();
  await replyWithMessages(a.msg, ['one', 'two']);
  assert.strictEqual(a.log.threadOpts.name, 'Copypasta');

  const b = makeMsg();
  await replyWithMessages(b.msg, ['one', 'two'], { threadName: 'x'.repeat(150) });
  assert.strictEqual(b.log.threadOpts.name.length, 100);
});

test('falls back to reply plus channel messages when a thread cannot be started', async () => {
  const { msg, log } = makeMsg({ failThread: true });
  const originalError = console.error;
  console.error = () => {};
  try {
    await replyWithMessages(msg, ['one', 'two', 'three']);
  } finally {
    console.error = originalError;
  }
  assert.deepStrictEqual(log.replies, ['one']);
  assert.deepStrictEqual(log.channelSends, ['two', 'three']);
  assert.deepStrictEqual(log.threadSends, []);
});

test('an empty array sends nothing', async () => {
  const { msg, log } = makeMsg();
  await replyWithMessages(msg, []);
  assert.deepStrictEqual(log.replies, []);
  assert.strictEqual(log.threadOpts, null);
});
