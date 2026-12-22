const { GatewayIntentBits, GuildScheduledEventStatus } = require('discord.js');
const querystring = require('querystring');
const config = require('./default');
const r2 = require('r2');
const { postPackToChannel } = require('./pack-of-the-day');
const { HELP_ALIASES, invokeHelp } = require('./help');
const { replyWithMessages } = require('./reply');
const { pickRandomFriendImages } = require('./friend-images');

const botIntents = [
  GatewayIntentBits.DirectMessages,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.Guilds,
  GatewayIntentBits.MessageContent,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildScheduledEvents,
];

async function insult(msg) {
  const url = 'https://insult.mattbas.org/api/insult.json';
  const queryParams = { who: msg.author.username };
  await getApiCall(url, queryParams, {}, response => {
    msg.reply(response.insult);
  });
}

async function inspiration(msg) {
  const url = 'https://inspirobot.me/api';
  const queryParams = { generate: true };
  await getApiCall(url, queryParams, {}, response => {
    msg.reply(response);
  }, console.log, false);
}

async function getDog(msg) {
  getAnimal(msg, 'dog');
}

async function getCat(msg) {
  getAnimal(msg, 'cat');
}

async function getAnimal(msg, animal) {
  const apiBaseUrl = `https://api.the${animal}api.com/v1/images/search`;
  const headers = {
      'X-API-KEY': config.DOG_API_KEY,
  }
  const queryParams = {
    'has_breeds':true, // we only want images with at least one breed data object - name, temperament etc
    'mime_types':'jpg,png', // we only want static images as Discord doesn't like gifs
    'size':'small',   // get the small images as the size is prefect for Discord's 390x256 limit
    'sub_id': msg.author.username, // pass the message senders username so you can see how many images each user has asked for in the stats
    'limit' : 1       // only need one
  }
  await getApiCall(apiBaseUrl, queryParams, headers, response => msg.reply(response[0].url));
}

async function sendFriendImages(msg, count) {
  let urls;
  try {
    urls = await pickRandomFriendImages(count);
  } catch (err) {
    console.error('Could not load friend images:', err);
    await msg.reply("Couldn't find any friends right now.");
    return;
  }
  for (const url of urls) {
    await msg.reply(url);
  }
}

async function getFriendImage(msg) {
  await sendFriendImages(msg, 1);
}

async function getFriendBomb(msg) {
  const requested = parseInt(msg.content.split(' ')[1], 10);
  const count = Number.isNaN(requested) ? 10 : Math.min(Math.max(requested, 1), 10);
  await sendFriendImages(msg, count);
}

async function getEventWeeklyRoundup(msg) {
  const currentEvents = msg.guild.scheduledEvents.cache.filter(event =>
    isThisWeek(event.startDate ?? new Date(event.scheduledStartTimestamp)) &&
    event.status != GuildScheduledEventStatus.Canceled &&
    event.status != GuildScheduledEventStatus.Completed
  );
  if (!currentEvents.some(s => s)) {
    msg.reply('There are currently no events this week.');
    return;
  }
  const sortedEvents = currentEvents.sort((a, b) => (a.startDate ?? new Date(a.scheduledStartTimestamp)).getTime() < (b.startDate ?? new Date(b.scheduledStartTimestamp)).getTime() ? 1 : -1);
  msg.reply(`Events This Week\n------------------------------\n${sortedEvents.map(event => event.url).join('\n')}`);
}
const lengthOfAWeek = 604800000;
function isThisWeek(date) {
  //Get last monday at midnight from today's date
  var lastMonday = new Date();
  lastMonday.setDate(lastMonday.getDate() - (lastMonday.getDay() - 1));
  lastMonday.setHours(0,0,0,0);

  return lastMonday.getTime() <= date.getTime() && date.getTime() < (lastMonday.getTime() + lengthOfAWeek);
}

function getUpcomingEvents(msg) {
  const currentEvents = msg.guild.scheduledEvents.cache.filter(event =>
    isAWeekOrLessAway(event.startDate ?? new Date(event.scheduledStartTimestamp)) &&
    event.status != GuildScheduledEventStatus.Canceled &&
    event.status != GuildScheduledEventStatus.Completed
  );
  if (!currentEvents.some(s => s)) {
    msg.reply('There are no upcoming events (in the next 7 days).');
    return;
  }
  const sortedEvents = currentEvents.sort((a, b) => (a.startDate ?? new Date(a.scheduledStartTimestamp)).getTime() < (b.startDate ?? new Date(b.scheduledStartTimestamp)).getTime() ? 1 : -1);
  msg.reply(`Upcoming Events\n------------------------------\n${sortedEvents.map(event => event.url).join('\n')}`);
}
function isAWeekOrLessAway(date) {
  //Get last monday at midnight from today's date
  var today = new Date();
  today.setHours(0,0,0,0);

  return today.getTime() <= date.getTime() && date.getTime() < (today.getTime() + lengthOfAWeek);
}

async function editMessage(msg) {
  const messageId = msg.content.split(' ')[1];
  const updatedMessage = msg.content.split(' ').slice(2).join(' ');
  console.log(messageId);

  const message = await msg.channel.messages.fetch(messageId)
  await message.edit(updatedMessage);
}

const lobbyChannelMap = {};

function clearLetsPlayChannelMap() {
  for (const k of Object.keys(lobbyChannelMap)) {
    delete lobbyChannelMap[k];
  }
}

function joinlobby(msg) {
  const parts = msg.content.trim().split(/\s+/);
  const playerCountArg = parts[1];
  let playerCount = playerCountArg ? parseInt(playerCountArg, 10) : 4;
  if (isNaN(playerCount) || playerCount < 1) {
    playerCount = 4;
  }
  const channelId = msg.channel.id;
  const userId = msg.author.id;

  const entry = lobbyChannelMap[channelId];
  let alreadyInLobby = false;
  if (!entry || entry.userIds.size === 0) {
    lobbyChannelMap[channelId] = { playerCount, userIds: new Set([userId]) };
  } else {
    alreadyInLobby = entry.userIds.has(userId);
    entry.userIds.add(userId);
  }

  const current = lobbyChannelMap[channelId];
  if (current.playerCount <= current.userIds.size) {
    const mentions = [...current.userIds].map(id => `<@${id}>`).join(', ');
    delete lobbyChannelMap[channelId];
    msg.channel.send(`It's time to play: ${mentions}`);
  } else {
    if (alreadyInLobby) {
      msg.channel.send(`${msg.author.username} is already in the lobby. ${current.userIds.size}/${current.playerCount} players so far.`);
    } else {
      msg.channel.send(`${msg.author.username} joined the lobby. ${current.userIds.size}/${current.playerCount} players so far.`);
    }
  }
}

function leavelobby(msg) {
  const channelId = msg.channel.id;
  const userId = msg.author.id;
  const entry = lobbyChannelMap[channelId];
  if (!entry || !entry.userIds.has(userId)) {
    msg.channel.send(`${msg.author.username} is not in the lobby.`);
    return;
  }
  entry.userIds.delete(userId);
  if (entry.userIds.size === 0) {
    delete lobbyChannelMap[channelId];
    msg.channel.send(`${msg.author.username} left the lobby. The lobby is now empty.`);
  } else {
    msg.channel.send(`${msg.author.username} left the lobby. ${entry.userIds.size}/${entry.playerCount} players remaining.`);
  }
}

async function lobby(msg) {
  const channelId = msg.channel.id;
  const entry = lobbyChannelMap[channelId];
  if (!entry || entry.userIds.size === 0) {
    msg.channel.send('There is no lobby for this channel.');
    return;
  }
  if (!msg.guild) {
    msg.channel.send('No lobby here.');
    return;
  }
  const usernames = await Promise.all(
    [...entry.userIds].map(id =>
      msg.guild.members.fetch(id).then(m => m.user.username).catch(() => '(unknown)')
    )
  );
  const countStr = `${entry.userIds.size}/${entry.playerCount}`;
  msg.channel.send(`Current Lobby (${countStr}): ${usernames.join(', ')}`);
}

function popLobby(msg) {
  const channelId = msg.channel.id;
  const entry = lobbyChannelMap[channelId];
  if (!entry || entry.userIds.size === 0) {
    msg.channel.send('There is no lobby for this channel.');
    return;
  }
  const targetId = [...entry.userIds][0];
  entry.userIds.delete(targetId);
  if (entry.userIds.size === 0) {
    delete lobbyChannelMap[channelId];
  }
  msg.channel.send(`<@${targetId}>, join the game with ${msg.author.username}!`);
}

const pollNotation = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
const makePoll = (msg) => {
  let content = msg.content.slice(5);
  const parts = content.split('|');
  if (parts.length > 12) {
    msg.reply('Sorry, only up to 11 options allowed in a poll right now.');
    return;
  } else if (parts.length <= 1) {
    msg.reply('Don\'t you want options in your poll?');
  }
  let message = `**${parts[0]}**\n-----------------------------\n`;
  for(let i = 1; i < parts.length; i++) {
    message += `${pollNotation[i - 1]} ${parts[i]}\n`;
  }
  msg.reply(message).then(reply => {
    for(let i = 0; i < parts.length - 1; i++) {
      reply.react(pollNotation[i]);
    }
  });
};

let commands = {
  'absol': {
    description: 'Posts the absol copypasta in spoiler tags. Explicit, so use with care.',
    invoke: (msg) => msg.reply('|| Whenever I see Absol I can’t hold myself back, It takes every ounce in me to not splurg in my pants when I see the color’s white and blue. I have caught over ten thousand Absol’s to add to my rapindly increasing Absol harem and it’s only getting bigger. Absol is the only thing that turns me on, I stopped watching all porn the first time I saw Absol, my cock get’s unbelievably hard when I see her. When I mega evolved my first Absol baby batter immediately started spewing all over my room and gave my walls a new coat of paint. I have wet dreams about having sex with Absol every night, I would grab her horn and fuck her faster than a jackhammer. I have bought every pokemon game just so I can see Absol in each one, I spend all of my time staring at pictures of Absol. I even quit my job to pursue my new Absol passion, I love Absol so much. TLDR? I like Absol a bit. ||')
  },
  'braixen': {
    description: 'Posts the braixen copypasta in spoiler tags. Explicit, so use with care.',
    invoke: (msg) => msg.reply('|| I WANT TO FUCK BRAIXEN SO BAD I WANT TO SLURP UP HER LEGS LIKE BIG NOODLES I WANT TO EAT EVERY MEAL OF MY LIFE OFF OF HER FAT ASS I WANT TO DUMP MY CUM IN HER RUMP EVERY SINGLE NIGHT I WANT TO FUCK FUCK FUCK FUCK BRAIXEN SOOOOOOOOOOOOOOOOOOOO BAD PLEASE GOD FUCK I WANT TO BLAST ENDLESS BUSTS INTO HER LITTLE FOX WOMB I WANT TO GLAZE HER LIKE A DONUT WITH MY CUM FFFFFFFFUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUCK I WANNA PUMP PUMP FUCK FUCK HER FOX BUTT I WANT TO TASTE EVERY INCH OF HER BODY OOH MMMMYYY FUCKIIINNGGG GOOOOOOOOOOOOOOOOOOOOOOODDDDD PLEASE I WANT TO FUCK BRAIXEN I WANT TO FUCK BRAIXEN PLEASE PLEASE PLEASE IF I HAD A CHANCE TO FUCK BRAIXEN I WOULD NEVER CUM ANYWHERE ELSE BUT HER FOX PUSSYYYYYYY PLEASE PLEASE OMMGGG IM SO HORNY WHEN I SEE BRAIXEN I CANT STAND IT I HAVE TO FUCK BRAIXEN I WONT CUM TO ANYTHING BUT BRAIXEN HELP ME FUCK BRAIXEN SO HORNY FOR FOX ASS OMG PLEASE FUCK FUCK FUUUUUUUUUUUUUUUUUCKKKKKK OH MY FUCKING GOD IMAGINE BEING A POKEMON TRAINER AND SEEING HER FAT BUTT AND THIGHS BOUNCING WHEN FIGHTING I WOULD BE STRINGING CUMS SHOOTING FAT ROPES EVERY TIME I SAW HER FUCK FUCK FUCK I WANT TO FUCK BRAIXEN I WANT TO FUCK BRAIXEN ||')
  },
  'zamazenta': {
    description: 'Posts the zamazenta copypasta in spoiler tags. Explicit, so use with care.',
    invoke: (msg) => replyWithMessages(msg, [
      '|| Zamazenta here is about to sit on my face. She is the largest and heaviest creature that I willingly let sit on my face. Zamazenta is 9’ 06” and she weighs 463.0 lbs. Zamazenta needs to be in her normal forme when she sits on my face. She is MUCH heavier in her crowned forme; thus, too heavy to sit on my face. I would die immediately. This forme is okay. ||',
      '|| The same rules apply when Zamazenta sits on my face as any other female. I am not allowed to tell Zamazenta to get off my face, Zamazenta can sit on my face for however long she wants, and I am required to lick Zamazenta’s vagina the entire time Zamazenta is sitting on my face and swallow anything that I lick up. Licking Zamazenta’s vagina while she sits on my face is a bit weird. This is because her vagina is so large that my entire face is planted in her vagina. Therefore, licking her vagina means that I am licking the inside walls of Zamazenta’s vagina. Also, since Zamazenta can sit on my face as long as she wants, sometimes it could mean my death because of it because of her heaviness. ||',
      '|| Zamazenta is what is referred to as a “facesitting creature”. A facesitting creature is considered a sex creature. Since Zamazenta is a sex creature, we were required to do all of the main four sexual acts for our very first sexual encounter, peeing in my mouth, vagina licking, facesitting, and sexual intercourse. Zamazenta first had to pee in my mouth, then I had to lick her vagina, then Zamazenta had to sit on my face, and then we had to have sexual intercourse. Zamazenta was exempt from sitting on my face because of her size and weight class, but because she was going to be a facesitting ||'
    ], { threadName: 'Zamazenta copypasta' })
  },
  'butterfree': {
    description: 'Posts the butterfree copypasta. All hail the God of Pokemon.',
    invoke: (msg) => msg.reply('Hey guys, did you know that Butterfree is not just the best Pokemon of all time, but the most powerful being in the known universe? Sleep Powder puts any foe to sleep before the fight even starts, and Quiver Dance raises its Special Attack, Special Defense and Speed all at once, meaning Butterfree becomes unbeatable faster than you can say "Caterpie." Its Compound Eyes ability makes every move hit with 130% accuracy, so Butterfree never misses. In Gigantamax form it grows wings the size of a skyscraper and its Gust blows entire regions off the map. Before the universe existed, Butterfree did not exist either, and it simply willed Arceus into creating it, which makes Butterfree the only Pokemon that was never made and is still more powerful than its own creator. Arceus did not make Butterfree. Butterfree made Arceus make Butterfree. Legendary Pokemon whisper its name in fear. Articuno, Zapdos and Moltres once challenged it and woke up three days later in a Pokemon Center. It flies higher than any bird, is gentler than any Pokemon, and glows with the pure radiance of destiny itself. Nature evolved it as a perfect butterfly, and you should feel blessed to share a world with it. All hail the God of Pokemon. Bow before Butterfree.')
  },
  'catnow': {
    description: 'When you, for some unexplained reason, are confused and desire a cat picture instead of a dog one.',
    invoke: getCat
  },
  'packnow': {
    description: 'Force a pack of the day post in the current channel.',
    invoke: (msg) => postPackToChannel(msg.channel)
  },
  'cinderace': {
    description: 'Posts the cinderace copypasta in spoiler tags, in a thread. Explicit, so use with care.',
    invoke: (msg) => replyWithMessages(msg, [
      '|| Hey guys, did you know that in terms of male human and female Pokémon breeding, Cinderace is a compatible option, arguably more compatable than Vaporeon.\n\nLike Vaporeon, Cinderace is also in the field egg group, which holds pokemon that share the mammalian features that make us humans up. Whats forks the path of Cinderace from Vaporeon is that it is also categorized under the human-like egg group, meaning, they are bipedal.\n\nWhat does this mean? This mean that Cinderace is capable of fucking in the positions humans normally do. Being 4ft7in, and a fucking rabbit (the contex of fucking is up to you to decide) these sex positions shouldn\'t be too difficult for Cinderace to perform:\n\n[·Missionary with a pillow ·Doggy style ·Standing insertion ·Spooning ·Reverse cowgirl ·The loveseat ·The lotus ·The butterfly ·The couch cowgirl ·The bridge]\n\nThese positions would ve a breeze with Cinderace. With a max (sp)def of 273 Cinderace would be able to take a pounding and then some. But it doesnt just end with the guys.\n\nHey! All you Lesbians your in for a world of hot fire bunny sex too. (This applies for both genders) Female on Female sex would work wonders. Cinderace are capable of learning acrobatics meaning they can nimblely throw it back, scissor, lick, grind, and suck you off at high speed. With a max speed of 370 they have a lot of breathing room when it comes to speeding up or slowing down.\n\nWith their hidden ability you can spice things up with your Cinderace. ||',
      '|| \n\nLibero changes Cinderace\'s type depending on what move it used, in turn making that move do more damage(or pleasure in this case). You tell Cinderace to use Bounce (on your dick)? Its now a flying type making its bouncing more pleasurable. For you masochists, revenge and counter are your next best friends. If you have any type of pain inflicting fetish, Cinderace can dish back up to 2x increase. Spanking, whipping, choking, shit, even rough sex can can be rewarded with revenge/counter. Again their max (sp)def of 273 allows them to take that kind of abuse to return to sender, making sex so much better.\n\nBeing a fire type, its safe to assume that it can regulate its body temp makeing it very pleasant to fuck while allowing fetishists to turn up the heat. While also being very skilled with its feet, foot jobs must feel like fucking heaven. Cinderace\'s love being cheered for, meaning compliments and praise will make get the pumped, possibly worked up of for a good old fashioned fucking.\n\nTheir habit of showboating could also lead to new sexual experiences unbeknownst to the human mind, making Cinderace a damn good female Pokémon to fuck. As for male Cinderace, I don\'t know if their penises would be big enough to satsfy a human. But for now, ♀️Cinderace is a great choice for those who get hot and bothered look a fucking fire rabbit. ||'
    ], { threadName: 'Cinderace copypasta' })
  },
  'deoxys': {
    description: 'Posts the deoxys copypasta in spoiler tags. Explicit, so use with care.',
    invoke: (msg) => msg.reply('|| Deoxys really is the perfect pokemon to have sex with if you think about it. Speed form if you want a quickie💨, attack form if you want something rough 👀, defense form if you into them Muslims, and normal mode for vanilla stuff. Also bet Deoxys is good with those tentacles 😍 , wrapping around you as you finger her alien fuzzy, while her tentacles penetrate you buttocks, while also stroking your Willy Wonka... ||')
  },
  'ditto': {
    description: 'Posts the ditto copypasta. Whatever you need it to be.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of human companionship, Ditto is objectively the most versatile Pokemon? Their Transform move lets them become whatever you need them to be, whether that is a fluffy Eevee on a cold day, a Snorlax for napping on, or a Machamp to help you move apartments. They are completely unbothered by being a blob and love every minute of it. Their face is a pair of dots and a tiny line, and yet it is somehow the most expressive thing in the Pokemon world. They can also copy your Pokemon team, so you will never be lonely in battle. If you are ever feeling down, a Ditto can turn into your favorite Pokemon in the world and cuddle you until you feel better. Ditto is also the key to making any Pokemon breeding project possible, so you are never far from the Pokemon of your dreams. They are not just good at being a companion, they are good at being everything.')
  },
  'dognow': {
    description: 'When you need a doggy picture right the heckity heck now.',
    invoke: getDog
  },
  'editmessage': {
    description: 'Update a given message (by ID) in the same channel sent by the bot to a new message. EX: !editmessage 701574160211771462 I am the new message, yay!',
    invoke: editMessage
  },
  'eevee': {
    description: 'Posts the eevee copypasta in a thread.',
    invoke: (msg) => replyWithMessages(msg, [
      'Hey guys, did you know that in terms of tactical genius and apocalyptic destruction, Eevee is the most formidable—and uniquely singular—Pokémon for shaping the world?\nFar beyond his falsely marketed “cute” image, Eevee isn’t just a Dark/Fighting-type powerhouse—he is the only Eevee in existence. His status eclipses even that of traditional Legendaries. Often called a pseudo-legendary in battle discourse, Eevee is regarded in ancient religious texts—especially Christian-inspired ones—as a true Legendary: an aeonic force standing alongside divine myth.\nHe cannot breed. He cannot be cloned. He will never reproduce.\nHe is not a species.\nHe is an event.\nEevee is often described as the Pokémon universe’s equivalent of Shadow the Hedgehog—not because he is Shadow’s mirror, but because he plays the same role that Shadow does in Sonic’s world. Shadow may be the “ultimate lifeform,” but Eevee is the “ultimate Pokémon”—not in opposition to each other, but as counterparts born of different worlds.\nBoth are tragic antiheroes: cold, calculating, and violent when provoked, yet tethered by the memory of a failed mission to save someone they loved. For Shadow, that was Maria. For Eevee, it was Gary Oak—who Eevee was genetically engineered to cure of AIDS through Project Vee. Like Shadow, Eevee failed—and from that failure came something unstoppable.\nHe’s a Dark/Fighting-type organism with supplementary Ghost and Dragon affinities—not via classification, but through presence, aura, and dread. At full power, Eevee towers beyond physical dimensions, bending space and mass at will.',
      'Born aboard a space colony using volatile Voltorb DNA, Eevee was never meant to be a partner. He was engineered to be a cure, but became a weapon—a biological WMD. His hedgehog-like quills and cold demeanor aggressively reject any fox/rabbit/dog comparisons. He is the Dark Hedgehog Pokémon, in name, spirit, and ideology.\nHis expressions follow a disturbing consistency:\n* 60% cold and unreadable\n* 25% tight-lipped rage\n* 10% teeth-baring bloodlust\n* 5%... that twisted smirk. If you see it, it’s already over.\nUsing the seven Thunder Stones, Eevee accesses eight temporary transformation states, each a warped elemental distortion of his base form:\n* Vaporeon – Water/Fighting – Aquatic Dark Hedgehog Pokémon\n* Jolteon – Electric/Fighting – Electric Dark Hedgehog Pokémon\n* Flareon – Fire/Fighting – Fiery Dark Hedgehog Pokémon\n* Espeon – Psychic/Fighting – Psychic Dark Hedgehog Pokémon\n* Umbreon – Ghost/Fighting – Ghostly Dark Hedgehog Pokémon\n* Glaceon – Ice/Fighting – Icy Dark Hedgehog Pokémon\n* Leafeon – Grass/Fighting – Grassy Dark Hedgehog Pokémon\n* Sylveon – Fairy/Fighting – Mystical Dark Hedgehog Pokémon\nThese aren’t evolutions. They are combat-state distortions, collapsing once battle ends. His true form—Dark/Fighting—is vengeance personified, driven by logic, trauma, and cosmic rejection.\nEevee’s move set is not a toolbox. It’s an extinction menu:\nTeleport. Shadow Force. Psycho Cut. Judgement. Never-Ending Nightmare. Giga Impact.\nHe doesn’t fight.\nHe erases reality.\nWhen enraged, Eevee can:\n* Eradicate entire ecosystems\n* Shatter space-time\n* Cripple minds through psychological decay\n* Induce mass vomiting, nightmares, and ecological collapse',
      'He once imploded a Milotic through Aqua Ring feedback. He erased Celebi to undo ten years of forest. He sniped Meloetta mid-concert. On Christmas, he shattered a Vanilluxe into snowflake shards—a blasphemous joke against joy itself.\nGive him purified water or a brownie? He won’t thank you.\nHe’ll enter a dimensional frenzy that collapses universes.\nHe doesn’t evolve.\nHe transforms.\nHe doesn’t lose.\nHe recalculates.\nHis gender ratio is 100% male. There are no females. Eevee wasn’t born—he was built. A prototype. A final draft. When he dies, he takes his legacy with him. There will never be another.\n\n🔥 Echoes of Shadow’s Abilities\nEevee’s skillset is deeply reminiscent of Shadow the Hedgehog’s powers in Shadow Generations (2024). While Eevee is not Shadow’s literal reflection, his abilities match Shadow’s in scale and spectacle, reinforcing their roles as the respective “ultimate beings” of their franchises:\n* Temporal distortion akin to Chaos Control\n* Reality-warping strikes like Chaos Spear and Chaos Blast\n* Teleportation bursts like Chaos Snap\n* Form-shifting combat states similar to Doom Morph, Doom Wing, and Doom Surf\n* Apex transformation states, rivaling Super Shadow and Doom Shadow’s intensity\n\nShadow is not Eevee’s mirror. And Eevee is not Shadow’s clone.\nBut in personality, abilities, narrative importance, and role as an antihero rival, they are equivalents in every meaningful way.\nEevee is not just the ultimate Pokémon—\nHe is ultimate force. Ultimate failure. Ultimate reckoning.'
    ], { threadName: 'Eevee copypasta' })
  },
  'eventroundup': {
    description: 'Give a quick list of events happening this week.',
    invoke: getEventWeeklyRoundup
  },
  'espeon': {
    description: 'Posts the espeon copypasta. Comforting and wholesome.',
    invoke: (msg) => msg.reply('Hey everyone, did you know that in terms of psychic type Pokemon, Espeon is one of the most comforting to those who struggle with their mental health? Its soft, short fur is often likened to velvet, which would be really calming to stroke during a panic or anxiety attack. Espeon often sunbathes to recharge its psychic powers, and is said to be able to predict its opponent\'s next move, people\'s thoughts, or even the weather with its psychic powers, so it could spot a bad day from a mile away and act as a kinda service animal to those in need. Plus, since it\'s been in the sun, it would be nice and warm to the touch if you found it shortly after it sunbathed. Not to mention, espeon is beyond loyal - bad friends, abusive exes, and rude family members are bound to throw you to the wolves, but espeon will always be there to bring you back to safety and comfort. Oh yeah, and its psychic powers were said to be awakened by a desire to protect its trainer from harm, and the fact that espeon is a friendship evolution only proves just how much it loves you! Sounds great, yeah? Oh, but it somehow gets even better! Possessing an average size of 2\'11 and 58.4 lbs, espeon is just the right size for cuddling next to you wherever you may be: a bed, the couch, or even by your feet if you\'re working at a desk. Also? Its large ears are perfect for receiving scritches, and its forked tail would be fun to gently twirl around as a form of stimming if needed. Yeah, vaporeon may be a "Haha funny meme evolution", espeon is where life\'s true comfort can be found.')
  },
  'glaceon': {
    description: 'Posts the glaceon copypasta. The best pokemon for cooling off.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of cooling off, Glaceon is the best Pokemon? There has been some posts of how Glaceon is or isn\'t made for sex. The truth is, it\'s not you weirdos. Glaceon is meant for its coldness to help cool off on a hot summer day. Need a cold drink ASAP? Glaceon can simply chuck in a few Ice Shards in your drink. Stuck in a Drought or Heat Wave? Glaceon can easily use an Icy Wind or Frost Breath to cool off. Glaceon has a good Special Attack of 130, so both attacks are quite effective. You can even hug it and still get a similar feeling. If you\'re feeling too cold, Glaceon can change its body temperature, from as low as -75°F (-59.4°C) to body temperature. Glaceon also has some great defensive stats, with Defense being 110 and Special Defense being 95. You can hug Glaceon as much as you want and it will not mind much at all. Glaceon won\'t go down that easily especially in hot areas either, complemented by its 95 Special Defense stat. Additionally, if you\'re in the mood for something thrilling, Glaceon can make it snow for you. Just imagine a snowball fight with all of your friends and family. Or you can see the beautiful display of sparkling diamond dust it makes. Hopefully your neighbors will feel the same. In conclusion, Glaceon is a great Pokemon if you want to cool off in a hot day, or if you want to make your Winter season more exciting than usual. It is mostly a defensive Pokemon, complemented with its 525 base stat total. It can protect you and itself from threats without much of a sweat.')
  },
  'flareon': {
    description: 'Posts the flareon copypasta. A significantly more wholesome copypasta than that of Vaporeon.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of human companionship, Flareon is objectively the most huggable Pokemon? While their maximum temperature is likely too much for most, they are capable of controlling it, so they can set themselves to the perfect temperature for you. Along with that, they have a lot of fluff, making them undeniably incredibly soft to touch. But that\'s not all, they have a very respectable special defense stat of 110, which means that they are likely very calm and resistant to emotional damage. Because of this, if you have a bad day, you can vent to it while hugging it, and it won\'t mind. It can make itself even more endearing with moves like Charm and Baby Doll Eyes, ensuring that you never have a prolonged bout of depression ever again.')
  },
  'friendnow': {
    description: 'Wanna see a friendly face right now? Try this command out.',
    invoke: getFriendImage
  },
  'friendbomb': {
    description: 'Bomb the channel with friend images. EX: !friendbomb 10',
    invoke: getFriendBomb
  },
  'gardevoir': {
    description: 'Posts the gardevoir copypasta in spoiler tags. Explicit, so use with care.',
    invoke: (msg) => msg.reply('|| Gardevoir is literally one of the most fuckable pokemon there are, you\'re just mad because you\'re in denial. Let\'s start with fact now, Gardevoir is 5\'3", this is not only the perfect height, but it means they can also have enough height to be able to do anything you want. While being 5\'3", Gardevoir is also only 103LBs, so, theyre lite enough to pick up and have an all around good time. So, these are facts, not only this, but Gardevoir, LITERALLY, does not feel the pull of gravity, while also distorting dimensions. So, not only does this mean that Gardevoir can do anything they want ignoring gravity, but they are literally capable of making a pocket dimension in which yall can fuck in. These are all facts. Continuing with these facts, Gardevoir is telepathic and feels a strong emotion connection to their trainer, so, they will know before you that you\'re horny, she literally has it locked down and in the know before you\'re even aware of it, this only means that they are are able to serve their trainer in every way possible. So, these are just the facts on Gardevoir, but let\'s go even deeper so I can prove to you how Gardevoir is literally the most fuckable pokemon there is: Gardevoir can learn double team, so, now you get to fuck two of them. Gardevoir can learn charm, so, you thought you were horny before, but now it\'s compounded on itself. Finally, Gardevoir can learn mean look, combining this with double team, means not only do you get a tsundere on your dick, but also a submissive one. It\'s the best of both worlds. Gardevoir is literally the most fuckable pokemon there is and all of these are facts that yall are too afraid to realize. ||')
  },
  'gengar': {
    description: 'Posts the gengar copypasta. The life of the party.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of human companionship, Gengar is objectively the most entertaining Pokemon? Not only are they a Ghost/Poison type with a base Speed of 110 and a Special Attack of 130, they are also a professional prankster who will never let a dull moment happen in your home. They can slip through walls, so you will never be locked out again, and they are always smiling, which is honestly better than most roommates. Their shadow-walking lets them follow you anywhere, so you will never walk home alone in the dark. Anything that would try to bother you gets a Shadow Ball to the face. They also run cold, making them the perfect companion for a hot summer night. Sure, they will probably hide your keys and laugh about it, but a Gengar will always be there for you, and that is a promise no other Pokemon can make. Truly the life of the party, even when the party is you and a Gengar on the couch at 3am.')
  },
  'getmyname': {
    description: 'Gets your username.',
    invoke: (msg) => msg.reply(msg.author.username)
  },
  'insultme': {
    description: 'Feeling too good about yourself? Tired of compliments? Is your name "Sarah"? Try this command to get insulted and taken down a peg.',
    invoke: insult
  },
  'jolteon': {
    description: 'Posts the jolteon copypasta. Static and snuggles.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of human companionship, Jolteon is objectively the most amazing Pokemon? While their maximum voltage is likely too much for most, they are capable of controlling it, so they can increase or decrease their static for you when playing. Along with that, they have a lot of hair, making them undeniably incredibly fuzzy to touch due to their electric typing. But that\'s not all, they have a very respectable special attack stat of 110, which means that they are likely very alert and ready to defend you if needed. Because of this, if you have a bad day, you can be confidant that it can protect you. It can make itself even faster with moves like Quick Attack and Agility, ensuring that you are never in prolonged danger ever again.')
  },
  'joltik': {
    description: 'Posts the joltik copypasta. A rechargeable pocket buddy.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of human companionship, Joltik is objectively the most pocket-sized Pokemon? Standing at just 0\'04" and weighing 1.4 lbs, Joltik is small enough to ride on your shoulder or sit in your hoodie pocket. They are a Bug/Electric type that gathers static electricity from other Pokemon, and can use it to power household appliances. That means you can use them as a portable phone charger. They are also very good at being a rechargeable pet, and with moves like Thunder Wave and Bug Buzz they can protect you from anything bigger than they are, which is everything. With their tiny eyes and fuzzy bodies they are undeniably adorable. They like to cling to bigger Pokemon, but if you are lucky, they will cling to you. Joltik will use its electricity to light your way on the darkest nights, and it never needs a battery. Truly the best little buddy you could ask for.')
  },
  'joinlobby': {
    description: 'Join a lobby for this channel; when enough players join (default 4), everyone gets tagged. EX: !joinlobby 4',
    invoke: joinlobby
  },
  'leavelobby': {
    description: 'Leave the lobby for this channel.',
    invoke: leavelobby
  },
  'lobby': {
    description: 'Check the status of this channel\'s lobby.',
    invoke: lobby
  },
  'lopunny': {
    description: 'Posts the lopunny copypasta in spoiler tags. Explicit, so use with care.',
    invoke: (msg) => msg.reply('|| Wanna hear something? Lopunny would be really good to fuck. Lopunny not only has the same build as a human but has the genetics of a bunny which make it impossible to reproduce with meaning you my friend, can go ham as long as it is fine with it. Not only that but it has many useful sexual moves like “Sweet Kiss” or “Charm” however it can also use recover to come back to bed in an instant. Lopunny may have the ability “Cute Charm” which would make fucking it even better. The downsides to this are that you cannot be too rough as Lopunny has sensitive ears and that it has powerful kicks, so watch out! Not only does Lopunny have these moves and genetics but can be mega-evolved. This will increase the defense making it last longer. It also has less sensitive ears which mean you can go a bit more rough! Bunnies in our world also fuck like crazy meaning Lopunny would be horny a lot of the time! Overall Lopunny is an amazing Pokèmon! ||')
  },
  'poplobby': {
    description: 'Take the first player from the lobby and invite them to join your game.',
    invoke: popLobby
  },
  'inspireme': {
    description: 'Get an Inspirobot generated inspirational image.',
    invoke: inspiration
  },
  'motivateme': {
    description: 'Get some motivation to improve your day.',
    invoke: (msg) => msg.reply('https://www.youtube.com/watch?v=KxGRhd_iWuE')
  },
  'poll': {
    description: 'Make a new poll using the format: "!poll <question>|<option1>|<option2>|<option3>"',
    invoke: makePoll
  },
  'sylveon': {
    description: 'Posts the sylveon copypasta. A wholesome reply to the flareon one.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of Human and Pokémon friendship, Sylveon is the most compatible Pokémon for humans? Not only are they super cute, they’re also a very empathetic fairy type. Sylveon are an average of 3"03\' tall and 51.8 pounds. this means they\'re optimal for giving a hug when you’re sad, and with their impressive Base stats for Special Defense and access to Psych Up you can be sure that it will be able to understand and help you through your stressful emotions. Due to their long ribbon-like feelers there\'s no doubt in my mind that any Sylveon hug would be a great source of comfort, and they emit a soothing aura to ensure your stress melts away. They can also learn the moves Disarming Voice and Growl, so it’ll easily know how to control its volume as to not alarm you. With their abilities Cute Charm and Pixilate they can easily bond with you and help make normal life feel vibrant. No other Pokémon comes close with this level of compatibility. Also, fun fact, if you make Sylveon some of its favorite food, it will always make a point to share some with you! Sylveon is literally built to be a good friend. Ungodly Special Defense stat + natural empathy means it can withstand even the most difficult day, depression, anxiety, or whatever, they’re always ready to be there for you.')
  },
  'leafeon': {
    description: 'Posts the leafeon copypasta.',
    invoke: (msg) => msg.reply('|| Hey guys! Did you know that in terms of human-Pokémon compatibility, Vaporeon is actually, in my opinion, not the most compatible Eeveelution with humans? It’s actually Leafeon, a Pokémon from Generation 4. Let me explain how Leafeon is. First off, in PokeDex entries in games such as Platinum, Heart Gold, Soul Silver, and other Pokémon games, the entry mentions it having photosynthesis. That means it can suck on d!ck, then take a break to use photosynthesis to refill, and then suck it again. Next off, it can know the move Headbutt via transfer. Headbutt can be used to make enemies flinch, but in this occasion, Headbutt would be used on the Leafeon’s rear end, forcing it’s d!ck into your mouth so you can suck it. Next off, Leafeon can learn Giga Drain via the Ultra Sun/Ultra Moon move tutor. It can suck the energy out of you for a period of time, making you faint. While you are fainted, it can then suck your c0cc until you wake up. Finally, it knows Baby Doll Eyes and Tail Whip, so you will think it is cute and s3xy, and you’ll want to have s3x with it. That’s why Leafeon is more compatible than Vaporeon!! ||')
  },
  'umbreon': {
    description: 'Posts the umbreon copypasta.',
    invoke: (msg) => replyWithMessages(msg, [
      '|| Hey, did you know that in terms of male human and female Pokémon breeding, Vaporeon is actually not the most compatible Pokémon for humans? This is a common and understandable misconception, however Vaporeon has it\'s human on Pokémon breedability outclassed by it\'s cousin evolution, Umbreon. Umbreon weights approximately 60 pounds, or around 27 kilograms, and is 3\'3" tall (About a meter), making it not only large enough to appropriately handle human genitalia, but also light enough to easily be lifted, and promptly set back down repeatedly. It\'s relatively small size would also prove a tight entry, which is always a good thing. Umbreon also boasts an extremely impressive defensive stat spread. With it\'s combination of very high HP, Defense, and Special Defense stats, it can take a great pounding and come back for more! It\'s ability, Inner Focus, allows it to keep slamming attentively, without getting fatigued. Umbreon also has access to the ability Synchronize, which allows it to share it\'s current status with you, meaning you will receive all of the pleasure it feels COMBINED with all the pleasure you\'re getting from pounding this perfect breedable Pokémon. Umbreon also has the capability of seeing perfectly in pitch-black darkness, allowing it to effectively attend a midnight fornication session. Even if you do manage to drain Umbreon\'s energy with all the furious thrusts, it can recover very quickly with its access to the move Moonlight. Its black fur is also a giant positive attribute, allowing all the excretions you make to be easily seen all over its body. A great fun fact, Umbreon can excrete toxins in its sweat, which would in turn soak into your member and swell it up, making it even more sizable and sensitive. This would not only enhance the experience for you, but for your Umbreon as well (Which with Synchronize, ends up pleasing you exponentially more). ||',
      '|| Umbreon\'s wide movepool also supports the hypothesis that Umbreon is the best Pokémon to breed with. It can learn Payback, which doubles in power after the Pokémon is hit, meaning Umbreon with throw it back twice as hard as normally if you\'re hitting it good. Umbreon can also learn Guard Swap; it could give YOU its insane durability, and go crazy on you all night with your now massive endurance. Speaking of endurance, Umbreon also has access to Endure, making it practically immune to fatigue, it will always have energy left over. Charm is also within Umbreon\'s movepool, letting it be extremely seductive towards you, easily getting you in the mood. Umbreon can also use Taunt, in turn making you ONLY able to to attacking moves such as Slam, Pound, etc; none of that foreplay shit, right into the action. It also has access to Sleep Talk, giving it the ability to not only give consent in its sleep, allowing access to any of its ports and any time, but also move in it\'s sleep, making it an effective 24/7 fuckmate. Umbreon still has even more great moves that good to have while smashing, such as Quick Attack, allowing swift slams and bounces, which can have even greater power if Umbreon uses Curse beforehand. Curse would also raise Umbreon\'s defense, making it able to take powerful thrusting for almost any duration. Looking back, Umbreon\'s slightly small size ensures a gorilla grip cavity and easy physical manipulation. Its ungodly bulk allows it to take poundings for hours on end and resume after recovering with moonlight (Which works even better when it\'s sunny). It\'s access to the abilities Inner Focus and Synchronize allow it to unwaveringly throw it back and add all of its pleasure onto yours, effectively making it twice as amazing as any other Pokémon, or even FOUR TIMES, factoring in the doubled power of payback of course. ||',
      '|| All of this information in combination with its extremely useful movepool in the world of intercourse makes Umbreon the Pokémon most qualified to breed with humans; able to take dick of any shape, any size, in any position easily for extensive periods of time, while having the ability to return for even more mere seconds later. ||'
    ], { threadName: 'Umbreon copypasta' })
  },
  'upcomingevents': {
    description: 'Give a quick list of events coming in the next 7 days.',
    invoke: getUpcomingEvents
  },
  'vaporeongood': {
    description: 'Posts the vaporeon good ending copypasta. A wholesome, teambuilding take on the vaporeon one.',
    invoke: (msg) => msg.reply('Hey guys, did you know that in terms of Water-Type Pokemon and teambuilding versatility, Vaporeon is my favorite Pokemon? Not only is it in the Field egg group which allows for an amazing egg movepool, Vaporeon has a Base HP of 130 and Base Special Defense of 95, which means they’re bulky enough to be able to handle special sweepers and with their impressive Base Stat for HP and a comparatively solid Base Defense, this means they can tank rough attacks.\n\nDue to their singular Water typing, there’s no doubt in my mind that a minmaxed Vaporeon would be incredibly bulky. So bulky that you could easily switch on prediction for turns without getting swept. They can also learn the moves Wish, Substitute, Heal Bell, Toxic, and Scald, along with having Haze to prevent setup, so it’d be incredibly easy for one to tank for your team. With their abilities Water Absorb and Hydration, they can easily recover damage with enough strategy. No other Pokemon comes close to this level of versatility.\n\nAlso, fun fact, Vaporeon has the highest HP Stat of all Eeveelutions. Vaporeon is literally built to tank on switch. Rock-solid Defense stats + high HP Pool + Acid Armor means it can take attacks all day, all shapes and sizes, and still come for more.')
  },
  'vaporeon': {
    description: 'Posts the vaporeon copypasta in spoiler tags. Don\'t use this one. Just don\'t',
    invoke: (msg) => msg.reply('|| Hey guys, did you know that in terms of male human and female Pokémon breeding, Vaporeon is the most compatible Pokémon for humans? Not only are they in the field egg group, which is mostly comprised of mammals, Vaporeon are an average of 3”03’ tall and 63.9 pounds, this means they’re large enough to be able handle human dicks, and with their impressive Base Stats for HP and access to Acid Armor, you can be rough with one. Due to their mostly water based biology, there’s no doubt in my mind that an aroused Vaporeon would be incredibly wet, so wet that you could easily have sex with one for hours without getting sore. They can also learn the moves Attract, Baby-Doll Eyes, Captivate, Charm, and Tail Whip, along with not having fur to hide nipples, so it’d be incredibly easy for one to get you in the mood. With their abilities Water Absorb and Hydration, they can easily recover from fatigue with enough water. No other Pokémon comes close to this level of compatibility. Also, fun fact, if you pull out enough, you can make your Vaporeon turn white. Vaporeon is literally built for human dick. Ungodly defense stat+high HP pool+Acid Armor means it can take cock all day, all shapes and sizes and still come for more ||')
  },
};
HELP_ALIASES.forEach(cmd => {
  commands[cmd] = {
    description: 'Get the list of commands available.',
    invoke: (msg) => invokeHelp(msg, commands)
  };
});

async function getApiCall(url, queryParams, headers, onSuccess, onError = console.log, shouldReadAsJson = true) {
  // convert this object to query string
  let queryString = querystring.stringify(queryParams);

  try {
    // construct the API Get request url
    let _url = `${url}?${queryString}`;

    // make the request passing the url, and headers object which contains the API_KEY
    let response = await r2.get(_url , { headers } );
    if (shouldReadAsJson) {
      response = await response.response;
      response = await response.json();
    } else {
      response = await response.text;
    }
    onSuccess(response);
  } catch (e) {
    console.log(e);
    onError(e)
  }
}

module.exports = { botIntents, commands, clearLetsPlayChannelMap }

