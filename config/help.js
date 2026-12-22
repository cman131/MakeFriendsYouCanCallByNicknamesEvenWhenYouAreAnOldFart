const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

const HELP_ALIASES = ['help', 'commands', 'commandlist', 'man'];
const HELP_DESCRIPTION = 'Get the list of commands available.';
const PER_PAGE = 10;
const MAX_DESCRIPTION = 200;

function truncate(text) {
  return text.length > MAX_DESCRIPTION ? text.slice(0, MAX_DESCRIPTION - 1) + '…' : text;
}

function byName(a, b) {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function buildEntries(commands) {
  const entries = [];
  for (const name of Object.keys(commands)) {
    if (HELP_ALIASES.includes(name)) continue;
    entries.push({ name, text: `**!${name}**: ${truncate(commands[name].description ?? '')}` });
  }
  const others = HELP_ALIASES.filter(a => a !== 'help').map(a => `!${a}`).join(', ');
  entries.push({ name: 'help', text: `**!help** (also ${others}): ${HELP_DESCRIPTION}` });
  entries.sort(byName);
  return entries.map(e => e.text);
}

function buildPages(commands, perPage = PER_PAGE) {
  const entries = buildEntries(commands);
  const total = Math.ceil(entries.length / perPage);
  const pages = [];
  for (let i = 0; i < total; i++) {
    pages.push(
      new EmbedBuilder()
        .setTitle('Available commands')
        .setDescription(entries.slice(i * perPage, (i + 1) * perPage).join('\n'))
        .setFooter({ text: `Page ${i + 1}/${total}` })
    );
  }
  return pages;
}

function buildComponents(page, total, ownerId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`help_${ownerId}_${Math.max(0, page - 1)}_p`)
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 0),
    new ButtonBuilder()
      .setCustomId(`help_${ownerId}_${Math.min(total - 1, page + 1)}_n`)
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= total - 1)
  );
}

function parseCustomId(customId) {
  const m = /^help_(\d+)_(\d+)_[pn]$/.exec(customId);
  return m ? { ownerId: m[1], page: Number(m[2]) } : null;
}

async function invokeHelp(msg, commands) {
  const pages = buildPages(commands);
  const name = `Help for ${msg.member?.displayName ?? msg.author.username ?? 'you'}`.slice(0, 100);
  try {
    const thread = await msg.startThread({ name, autoArchiveDuration: 60 });
    await thread.send({
      embeds: [pages[0]],
      components: [buildComponents(0, pages.length, msg.author.id)],
    });
  } catch (e) {
    console.error('Failed to start help thread:', e);
    await msg.reply("I couldn't start a help thread here. Try !help in a regular server channel.").catch(() => {});
  }
}

async function handleHelpPage(interaction, commands) {
  const parsed = parseCustomId(interaction.customId);
  if (!parsed) return;
  if (interaction.user.id !== parsed.ownerId) {
    await interaction.reply({ content: "This isn't your help menu. Run !help to get your own.", ephemeral: true });
    return;
  }
  const pages = buildPages(commands);
  const page = Math.min(Math.max(parsed.page, 0), pages.length - 1);
  await interaction.update({
    embeds: [pages[page]],
    components: [buildComponents(page, pages.length, parsed.ownerId)],
  });
}

module.exports = {
  HELP_ALIASES,
  HELP_DESCRIPTION,
  MAX_DESCRIPTION,
  buildPages,
  buildComponents,
  parseCustomId,
  invokeHelp,
  handleHelpPage,
};
