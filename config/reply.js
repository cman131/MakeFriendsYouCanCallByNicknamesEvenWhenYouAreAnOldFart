const THREAD_NAME_MAX = 100;

/**
 * Reply to a command with one message or several.
 *
 * - A single message (a string, or an array with one string) is sent as a normal reply.
 * - Multiple messages are sent into a new thread started on the command message, so
 *   long output does not clog the channel.
 *
 * If a thread can't be started (for example in a DM), the messages are sent as a reply
 * followed by plain channel messages instead.
 *
 * @param {import('discord.js').Message} msg The command message.
 * @param {string|string[]} messages A message, or messages in the order they should appear.
 * @param {{ threadName?: string }} [options]
 */
async function replyWithMessages(msg, messages, { threadName = 'Copypasta' } = {}) {
  const parts = Array.isArray(messages) ? messages : [messages];
  if (parts.length === 0) return;

  if (parts.length === 1) {
    await msg.reply(parts[0]);
    return;
  }

  let thread;
  try {
    thread = await msg.startThread({
      name: threadName.slice(0, THREAD_NAME_MAX),
      autoArchiveDuration: 60,
    });
  } catch (e) {
    console.error('Failed to start thread, falling back to channel messages:', e);
    await msg.reply(parts[0]);
    for (const part of parts.slice(1)) {
      await msg.channel.send(part);
    }
    return;
  }

  for (const part of parts) {
    await thread.send(part);
  }
}

module.exports = { replyWithMessages };
