const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

const HELP_ALIASES = ['help', 'commands', 'commandlist', 'man'];
const PER_PAGE = 10;
const MAX_DESCRIPTION = 200;

function truncate(text) {
  return text.length > MAX_DESCRIPTION ? text.slice(0, MAX_DESCRIPTION - 1) + '…' : text;
}

function buildEntries(commands) {
  const entries = [];
  for (const name of Object.keys(commands).sort()) {
    if (HELP_ALIASES.includes(name)) continue;
    entries.push(`**!${name}**: ${truncate(commands[name].description)}`);
  }
  const others = HELP_ALIASES.filter(a => a !== 'help').map(a => `!${a}`).join(', ');
  entries.push(`**!help** (also ${others}): ${truncate('Get the list of commands available.')}`);
  return entries.sort((a, b) => a.localeCompare(b));
}

function buildPages(commands, perPage = PER_PAGE) {
  const entries = buildEntries(commands);
  const total = Math.max(1, Math.ceil(entries.length / perPage));
  const pages = [];
  for (let i = 0; i < total; i++) {
    pages.push(
      new EmbedBuilder()
        .setTitle('Available commands')
        .setDescription(entries.slice(i * perPage, (i + 1) * perPage).join('\n') || 'No commands.')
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

module.exports = { HELP_ALIASES, buildPages, buildComponents, parseCustomId };
