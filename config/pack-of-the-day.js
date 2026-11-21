const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { getCollection } = require('./db');
const { getLatestSets, getBoosterCards } = require('./scryfall');
const { buildPlayBooster, canBuildBooster } = require('./booster');
const { renderPackImage } = require('./pack-image');

const CHANNEL_IDS = ['1516781329633509396']; // 368545752580096011 #card-games pandaplaza
const MAX_SET_CANDIDATES = 5;
const PACK_COLUMNS = 5;

const LABEL_FILTER = new Set(['a', 'an', 'the', 'of', 'to', 'and', 'or', 'in', 'on', 'at', 'for', 'with']);

function getButtonLabel(pick, cardNames) {
  const name = cardNames?.get(pick);
  let buttonLabel = pick.replace('-', '');
  if (!name) return buttonLabel;
  const words = name.split(' ').filter(w => !LABEL_FILTER.has(w.toLowerCase()));
  if (words.length >= 2) {
    buttonLabel = words.map(w => w[0].toUpperCase()).join('');
  }
  if (words.length === 1)
  {
    buttonLabel = words[0][0] + words[0][1];
  }
  return buttonLabel.slice(0, 2);
}

function buildPackRows(cardNames) {
  const count = cardNames?.size || 15; // 15 keeps old cube-pack sessions rendering as 3x5
  const rows = [];
  for (let r = 1; (r - 1) * PACK_COLUMNS < count; r++) {
    const row = new ActionRowBuilder();
    for (let c = 1; c <= PACK_COLUMNS && (r - 1) * PACK_COLUMNS + c <= count; c++) {
      const pick = `${r}-${c}`;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`pack_vote_${pick}`)
          .setLabel(getButtonLabel(pick, cardNames))
          .setStyle(ButtonStyle.Primary)
      );
    }
    rows.push(row);
  }
  return rows;
}

function buildTallyText(counts, cardNames) {
  const nonZero = [...counts.entries()].filter(([, n]) => n > 0);
  if (nonZero.length === 0) return '';
  const total = nonZero.reduce((sum, [, n]) => sum + n, 0);
  const sorted = nonZero.sort(([, a], [, b]) => b - a).slice(0, 5);
  const parts = sorted.map(([pick, n], i) => {
    const name = cardNames?.get(pick);
    const label = name ? `${name} (${n})` : `${pick} (${n})`;
    return `${i + 1}. ${label}: ${Math.round(n / total * 100)}%`;
  }).join('\n');
  return `\nVotes (${total} total):\n||${parts}||`;
}

const MTG_TYPES = ['Land', 'Creature', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker', 'Battle'];
const COLOR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

function normalizeCmc(cmc) {
  return cmc >= 6 ? '6+' : String(cmc);
}

function extractPrimaryType(typeStr) {
  if (!typeStr) return null;
  return MTG_TYPES.find(t => typeStr.includes(t)) ?? null;
}

async function buildUserStatsEmbed(userId) {
  const sessions = await getCollection('packSessions')
    .find({ 'votes.userId': userId }, { projection: { cards: 1, votes: 1 } })
    .toArray();

  const colorCounts = {};
  const typeCounts = {};
  const cmcCounts = {};
  let totalPicks = 0;

  for (const session of sessions) {
    const vote = session.votes?.find(v => v.userId === userId);
    if (!vote) continue;
    const card = session.cards?.find(c => c.pick === vote.pick);
    if (!card) continue;
    totalPicks++;

    if (!card.color_identity?.length) {
      colorCounts['Colorless'] = (colorCounts['Colorless'] ?? 0) + 1;
    } else {
      for (const c of card.color_identity) {
        const name = COLOR_NAMES[c] ?? c;
        colorCounts[name] = (colorCounts[name] ?? 0) + 1;
      }
    }

    const type = extractPrimaryType(card.type);
    if (type) typeCounts[type] = (typeCounts[type] ?? 0) + 1;

    if (card.cmc != null) {
      const bucket = normalizeCmc(card.cmc);
      cmcCounts[bucket] = (cmcCounts[bucket] ?? 0) + 1;
    }
  }

  function top2(counts, denominator) {
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 2)
      .map(([k, n]) => `${k}: ${Math.round(n / denominator * 100)}%`)
      .join('\n') || 'No data';
  }

  return new EmbedBuilder()
    .setTitle('🎲 Your Pick History')
    .setDescription(`Based on ${totalPicks} total pick${totalPicks !== 1 ? 's' : ''}`)
    .setColor(0x5865F2)
    .addFields(
      { name: '🎨 Colors', value: top2(colorCounts, totalPicks), inline: true },
      { name: '📋 Types', value: top2(typeCounts, totalPicks), inline: true },
      { name: '⚡ CMC', value: top2(cmcCounts, totalPicks), inline: true },
    );
}

function toPackCards(cards) {
  return cards.map((card, i) => ({
    pick: `${Math.floor(i / PACK_COLUMNS) + 1}-${(i % PACK_COLUMNS) + 1}`,
    name: card.name,
    color_identity: card.color_identity,
    scryfall_id: card.id,
    cmc: card.cmc,
    type: card.type_line,
    rarity: card.rarity,
  }));
}

// Newest eligible set that actually has enough cards on Scryfall yet.
async function pickLatestSet() {
  const sets = await getLatestSets();
  for (const set of sets.slice(0, MAX_SET_CANDIDATES)) {
    const cards = await getBoosterCards(set.code);
    if (canBuildBooster(cards)) return { set, cards };
  }
  return null;
}

async function postPackToChannel(channel) {
  let set, boosterCards;
  try {
    const found = await pickLatestSet();
    if (!found) {
      console.error('postPackToChannel: no eligible set with a buildable booster');
      return;
    }
    set = found.set;
    boosterCards = buildPlayBooster(found.cards);
  } catch (e) {
    console.error(`postPackToChannel: failed to build pack: ${e}`);
    return;
  }

  const cards = toPackCards(boosterCards);
  const cardNames = new Map(cards.map(c => [c.pick, c.name]));
  let baseContent = `New day, new pack! - ${set.name} (${set.code.toUpperCase()})\nWhat is your pack 1 pick 1?`;
  const files = [];

  try {
    files.push(new AttachmentBuilder(await renderPackImage(boosterCards), { name: 'pack.png' }));
  } catch (e) {
    console.error(`postPackToChannel: image render failed, posting text list: ${e}`);
    baseContent += '\n\n' + cards.map(c => `${c.pick}: ${c.name}`).join('\n');
  }

  const msg = await channel.send({ content: baseContent, files, components: buildPackRows(cardNames) });
  await getCollection('packSessions').insertOne({
    messageId: msg.id,
    channelId: channel.id,
    setCode: set.code,
    setName: set.name,
    imageUrl: msg.attachments.first()?.url ?? null,
    baseContent,
    postedAt: new Date(),
    cards,
    votes: [],
  }).catch(e => console.error('Pack DB insert failed:', e));
}

function postPackOfTheDay(client) {
  for (const channelId of CHANNEL_IDS) {
    const channel = client.channels.cache.get(channelId);
    if (channel) postPackToChannel(channel);
  }
}

async function handlePackVote(interaction) {
  const pick = interaction.customId.replace('pack_vote_', '');
  const messageId = interaction.message.id;

  const session = await getCollection('packSessions').findOneAndUpdate(
    { messageId, 'votes.userId': { $ne: interaction.user.id } },
    { $push: { votes: { userId: interaction.user.id, pick, votedAt: new Date() } } },
    { returnDocument: 'after', maxTimeMS: 2000 }
  );

  if (!session) {
    const existing = await getCollection('packSessions').findOne(
      { messageId },
      { projection: { cards: 1, votes: 1 }, maxTimeMS: 2000 }
    );
    if (!existing) {
      return interaction.reply({ content: 'Pack session not found.', ephemeral: true });
    }
    const userVote = existing.votes?.find(v => v.userId === interaction.user.id);
    const priorCardName = userVote
      ? new Map((existing.cards ?? []).filter(c => c.name).map(c => [c.pick, c.name])).get(userVote.pick)
      : null;
    const alreadyVotedMsg = priorCardName
      ? `You already voted for ${priorCardName}!`
      : 'You already voted!';
    const statsEmbed = await buildUserStatsEmbed(interaction.user.id);
    return interaction.reply({ content: alreadyVotedMsg, ephemeral: true, embeds: [statsEmbed] });
  }

  const cardNames = new Map((session.cards ?? []).filter(c => c.name).map(c => [c.pick, c.name]));
  const counts = new Map();
  for (const { pick: p } of session.votes) {
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  const newContent = session.baseContent + '\n----' + buildTallyText(counts, cardNames) + '\n----';
  await interaction.update({ content: newContent, components: buildPackRows(cardNames) });
  const statsEmbed = await buildUserStatsEmbed(interaction.user.id);
  return interaction.followUp({ ephemeral: true, embeds: [statsEmbed] });
}

module.exports = { postPackOfTheDay, postPackToChannel, handlePackVote };
