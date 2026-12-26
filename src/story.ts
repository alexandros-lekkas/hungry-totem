/**
 * Every word in a match: what the totem says, what the last tourists wrote down, and how it ended.
 *
 * The host's Story watches the world each tick and speaks through game events. It keeps its own random
 * numbers, made from the match seed, so the same match always tells the same story.
 *
 * Who hears what: a `tip` goes to one player. Lines about hidden things (who the traitor is, where the
 * killer walks) are hints: only the holder hears them, and they may be lies. Everything else may only use
 * what that player can already see. Never pick a line by somebody else's role.
 */
import { Deal, foeOf, isAsked, EVEN, type Act, type Grudge, type What } from './sim/weight';
import { carriedBy } from './sim/current';
import { seatsFor } from './sim/balloon';
import { crewAway, isPart, neededIn, scaresFor, type Game, type KillerLook, type Player, type World } from './sim/game';
import { rowedOff } from './sim/twists';
import { HIMSELF } from './sim/gimmick';
import { isKnot } from './sim/knots';
import { ownOffer } from './sim/offer';
import { nightOf, type Night } from './deck';
import { BOAT, DECOR, HIDING_SPOTS, LOCKS, PLACES, dist, makeRng, nearestPlace, type Place, type Vec2 } from './sim/island';
import { inCage } from './sim/vaulthouse';

/** How hungry the totem sounds. It is also the only sign of how much it lies. */
export type Mood = 0 | 1 | 2 | 3;

/** What a hint is about, so the screen can draw it next to the words. */
export type Sign = 'fuel can' | 'battery' | 'propeller' | 'hunter' | 'eye' | 'snake' | 'yell' | 'deal' | 'totem';

export const moodOf = (belly: number): Mood => (belly >= 62 ? 0 : belly >= 36 ? 1 : belly >= 18 ? 2 : 3);

// --- Before the match ---------------------------------------------------------------------------------

/** The one line under your role while the island loads. Under 60 letters. */
export const CARD: Record<'survivor' | 'traitor' | KillerLook, string> = {
  survivor: 'Fix the boat. Escape together.',
  traitor: 'Help the killer. If half escape, you lose.',
  fisherman: 'You\'re the killer. Don\'t let them escape.',
  clown: 'You\'re the killer. Don\'t let them escape.',
  hermit: 'You\'re the killer. Don\'t let them escape.',
  junkman: 'You\'re the killer. Don\'t let them escape.',
};
/** The same, with the number where a room has one of its own (`neededIn`). */
export function cardFor(who: keyof typeof CARD, room: number): string {
  const n = neededIn(room);
  if (!n) return CARD[who];
  if (who === 'traitor') return CARD.traitor.replace('half', count(n));
  return who === 'survivor' ? `${big(count(n))} of you must escape.` : `You are the killer. If ${count(n)} escape, you lose.`;
}
/** Under the title at the end, when some got away and it was too few. */
export const tooFew = (world: Pick<World, 'players' | 'twist'>): string => {
  const n = neededIn(world.players.length);
  const away = crewAway(world.players, rowedOff(world));
  // The title counts whoever sailed, also a traitor.
  const sold = world.players.some((p) => p.role === 'traitor' && p.status === 'escaped');
  return n && world.players.some((p) => p.status === 'escaped') && away < n ? `${big(count(n))} had to escape${sold ? ', not counting the traitor' : ''}.` : '';
};

const OPENING = [
  'Oh good. Delivery.',
  'You washed up nicely.',
  'Your guide went for help. Lovely man. Bit salty.',
  'Nobody signed for you. So you are mine.',
  'The last group stayed for dinner. Mine.',
  'Did you bring snacks? Think carefully.',
  'Your boat broke down. I broke it down.',
  'You are awake. He prefers that.',
  'Smell that? Sunscreen. My favourite.',
  'You paid for this? Oh, that\'s wonderful.',
  'The brochure said unspoilt. I wrote the brochure.',
  'Mind the bones. Last season\'s.',
  'All inclusive. You are what\'s included.',
  'Most boats turn back at the mist. Thank you for not.',
  'You\'re early. The last ones are still warm.', 'Shoes off in the sand, please. He counts them.', 'You swam. How sweet. There\'s no bar over here either.', 'I heard you scream when the engine stopped. Good lungs.',
  'Welcome. Breakfast is at eight. You should have come at seven.', 'Five stars, it says. I ate three of them.', 'Did anyone tell your families? No? Perfect.', 'The last guests left their towels. And their teeth.',
];
/** In place of the opening when tonight is another kind of night: the first thing anybody reads. It names the thing, never where it is. */
export const TONIGHT: Partial<Record<Night, string[]>> = {
  boar: ['A boar sleeps out there tonight. Be quiet. Or be quick.', 'That snoring? A boar. It wakes up hungry. I know the feeling.', 'There is a wild boar tonight. It hates noise. And guests.'],
  crate: ['Look up. A plane is bringing a crate. The cake in it is mine.', 'Hear that plane? It drops a crate soon. I ordered cake.', 'A crate comes by plane tonight. Bring me the cake. Don\'t lick it.'],
  parrots: ['The parrots are out tonight. They repeat what they hear.', 'Mind the parrots tonight. They tell everybody everything.'],
  drums: ['I locked a house tonight. One of your parts is in it.', 'One house is locked tonight, with a part inside. Think. It\'s free.', 'A part is locked in a house tonight. The key is a riddle.'],
  chaos: ['I couldn\'t choose tonight. So you get everything.', 'Tonight I play too. You\'ll hear me laugh first.'],
  slides: ['I locked a house tonight. One of your parts is in it.', 'One house is locked tonight, with a part inside. Bring a friend.', 'A part is locked in a house tonight. The key is a riddle.'],
  mill: ['I locked the mill tonight. One of your parts is in it.', 'The mill is locked tonight, with a part inside. Come heavy.', 'A part is locked in the mill tonight. It opens for two.'],
  heads: ['The moon looks after one of your parts tonight. Show it the way.', 'A part is locked up with my cousins tonight. Turn their heads.', 'One of your parts is in the dark tonight. Bring it some moon.'],
  bells: ['There is a part behind the bells tonight. Ring nicely.', 'The bell house has one of your parts. Listen first. Then ring.', 'A part is locked up with the bells tonight. He loves the bells.'],
};
/** What the killer reads in place of a line for his guests: no part is his, and nobody is his friend. Everything not in here is true for him too. */
export const FOR_HIM: Record<string, string> = {
  'I locked a house tonight. One of your parts is in it.': 'I locked a house tonight. Something they need is in it.',
  'One house is locked tonight, with a part inside. Think. It\'s free.': 'One house is locked tonight, with a part inside. They\'ll have to come.',
  'One house is locked tonight, with a part inside. Bring a friend.': 'One house is locked tonight, with a part inside. They\'ll have to come.',
  'A part is locked in a house tonight. The key is a riddle.': 'A part is locked in a house tonight. They get a riddle. You get time.',
  'I locked the mill tonight. One of your parts is in it.': 'I locked the mill tonight. Something they need is in it.',
  'The mill is locked tonight, with a part inside. Come heavy.': 'The mill is locked tonight, with a part inside. They\'ll have to come.',
  'A part is locked in the mill tonight. It opens for two.': 'A part is locked in the mill tonight. They\'ll come in twos.',
  'The bell house has one of your parts. Listen first. Then ring.': 'Something they need is in the bell house. You will hear them.',
  'The moon looks after one of your parts tonight. Show it the way.': 'The moon looks after something they need tonight. They\'ll be busy.',
  'A part is locked up with my cousins tonight. Turn their heads.': 'Something they need is with my cousins tonight. They\'ll be busy.',
  'One of your parts is in the dark tonight. Bring it some moon.': 'Something they need is in the dark tonight. They\'ll have to come.',
  'There is a part behind the bells tonight. Ring nicely.': 'Something they need is behind the bells tonight. You will hear them.',
  'A part is locked up with the bells tonight. He loves the bells.': 'A part is locked up with the bells tonight. When it rings, it\'s them.',
  'Don\'t answer if it sounds like {name}.': '{name} won\'t be answering any more.',
};
/** Once, when the radio wakes: from then on there are two ways out. */
const choice = (players: number) => `Use the radio to call a balloon for ${seatsFor(players) > 1 ? 'two' : 'one'}.`;
/** This one is news, whoever is near. */
export const saysTonight = (text: string) => text === choice(5) || text === choice(8) || text === CARRIED || Object.values(TONIGHT).some((lines) => lines.some((l) => l === text || FOR_HIM[l] === text));
const DEAL = [
  'Get close to a friend. Tell the killer where. Just once.',
  'Of your {n} friends, I only need one. Get close and tell the killer.',
  'Find a friend. Tell the killer where. Try to look surprised.',
  'Tell on one friend or steal a part off the boat. Your pick.',
];
/** The offer, by what hurts. Each says what yes brings, and what it costs. */
const OFFER = {
  hurt: ['Have a heart. It costs one friend. Perhaps your seat, too.', 'That looks sore. Give me a friend. If the rest leave, you stay.', 'You could use a heart. I want a friend for it, and maybe your seat.'],
  alone: ['Shall he go to the others? If they leave, you stay.', 'I can send him to the others. It may cost you the boat.', 'Give me one of the others, and maybe your seat.'],
  left: ['They\'re leaving without you. I can stop that boat. I keep your seat.', 'Hear the engine? I can make it cough. Your seat is mine, then.', 'There goes your seat. I can stop it. Then you owe me.'],
};
/** To whoever was sold last time, or left behind. {name} did it, and is here again. */
const GRUDGE: Record<Grudge['what'], string[]> = {
  told: ['{name} sold you last time. Get even? It may cost your seat.', 'I kept {name}\'s contract. Swap? If the rest leave, you stay.', 'Last time {name} told him. Your turn? It may cost your seat.'],
  left: ['{name} left you here last time. Get even? It may cost your seat.', '{name} took the boat last time. Swap? If the rest leave, you stay.', '{name} didn\'t wait last time. Your turn? It may cost your seat.'],
};
/** His part is done and theirs is not. */
const SIGNED = ['I kept my word. Run. Now keep yours.', 'He sniffs elsewhere for a while now. Run. You still owe me.', 'You won\'t tire for a while. You still owe me a friend.'];
/** Signed by stopping the boat: that was their part already. */
const STOPPED = ['There. It coughed. Now keep that boat here, or I keep you.', 'That boat was what you owed. If half of them leave, you stay.', 'Boat stopped. We\'re even. Unless they leave. Then you stay.'];
const REFUSED = ['Suit yourself. Keep the heart.', 'How noble. I\'ll ask somebody less so.', 'Fine. I\'ll remember you said that. I won\'t mention it.'];
const WANT_TELL = ['You owe me a friend. Go and stand near one.', 'Now show him one of them. Get close first.', 'Pick a friend. The slow one, if you like.'];
const WANT_STEAL = ['You owe me a part. Take one off that boat.', 'That boat has something of mine. Fetch.', 'Now break the boat again. One part will do.'];
const PAID = [
  'Paid. If half of them leave, you stay here with me.',
  'Green hands suit you. If half of them leave, you stay.',
  'We\'re even. If half of them leave, I keep you.',
];
/** The first time nobody is near who could be told on. */
const CRY = ['Nobody near? Scream over there. He\'ll go and look.', 'All alone? Pick a spot and I\'ll scream there. They always come.', 'Look somewhere far. I\'ll scream there, in a friend\'s voice.'];
const CONFESSED = ['You told them? I liked you.', 'Nobody has ever given it back. It isn\'t hygienic.', 'Fine. He knows where you are now. I told him.'];
/** Said about the bargain, so never held back like small talk. */
/** The same where the number is told (`neededIn`). */
const [STOPPED_N, PAID_N] = [STOPPED, PAID].map((pool) => pool.map((line) => line.replace('half of them', '{n} of them')));
const BARGAIN: string[][] = [STOPPED_N, PAID_N, ...Object.values(OFFER), ...Object.values(GRUDGE), SIGNED, STOPPED, REFUSED, WANT_TELL, WANT_STEAL, PAID, CRY, CONFESSED];
const WAKE: Record<KillerLook, string[]> = {
  fisherman: ['No fish again? Then bring me those.', 'Up. The tide brought people.', 'You owe me a dinner. There it goes, running.'],
  clown: ['Your audience is here. They think they can leave.', 'Curtain. And lock the doors this time.', 'Someone came to the show. Don\'t let them go early.'],
  hermit: ['They have a boat. You remember boats.', 'You missed yours by a minute. Make them miss theirs.', 'New guests. They think they are going home. Like you did.'],
  junkman: ['They\'re picking up parts. You are a part.', 'Somebody threw you out once. Look who wants you now.', 'Go and lie down. They\'ll come to you.'],
};

/** What a match begins with, for whoever it is. It stays true for a while. */
const begins = [OPENING, DEAL, ...Object.values(WAKE), ...Object.values(TONIGHT), Object.values(FOR_HIM)].flat().map((l) => l.split('{n}'));
export const isOpening = (text: string) => begins.some(([a, b]) => (b === undefined ? text === a : text.startsWith(a) && text.endsWith(b)))
  || Object.values(RIDDLE).some((r) => text === fill(CLUE, { part: 'propeller', riddle: r }));
/** What a duel begins with for whoever runs. There is no time to look for it on the whole island. */
const CLUE = '{Part}. {Riddle}';

// --- Said to whoever holds it ----------------------------------------------------------------------------

const PICKUP = {
  first: [
    'Finally. Hands.', 'Both hands. I\'m not a melon.', 'Soft hands. Office job?', 'Up we go. What\'s for dinner?',
    'Careful. I\'m older than your country.', 'Higher. I like to see my island.',
  ],
  again: ['You came back. I told the crab you would.', 'Missed me.', 'And I had just got comfortable.', 'I\'ve told my cousin about you.', 'Again? People will talk.'],
  thrown: ['You THREW me.', 'We are going to talk about the throwing.', 'I bounced. Did you enjoy that? I bounced.'],
  sea: ['I have been in the sea. I met a crab. We don\'t speak.', 'I\'m wet, I\'m cold, and I blame you.'],
  widow: ['{name} was holding me. Then {name} wasn\'t.', '{name} dropped me. I hear it went badly for {name}.'],
  shared: ['Oh. We\'re sharing.', '{name} held me lower. I liked it lower.', 'New hands. {name} had a nicer grip.'],
  killer: ['Ah. Staff.', 'You again. Wash your hands.', 'You. Closer to the screaming, please.'],
};

/** Once for everybody the sea takes along. */
export const CARRIED = 'The sea wants you. Swim back. You\'re mine.';

const CALL = [
  'Hey. Legs. Over here.', 'You look lost. I\'m not.', 'Don\'t step over me. Everybody steps over me.',
  'Pick me up. I know where things are.', 'Excuse me. I\'m on the floor.', 'Down here. The handsome one.',
];
const CALL_FOOD = ['Is that food? Bring it here.', 'You\'ve got food. I can hear it.', 'You. With the lunch.'];

const FED: Record<Mood, string[]> = {
  0: ['I\'m full. Keep going.', 'I couldn\'t possibly. Closer.', 'This is how the fisherman started.', 'You\'ll spoil me. Do.'],
  1: ['Was that yours? Even better.', 'Finally. I was about to eat the menu.', 'I taste effort. And a bit of sand.', 'Yes. That. Every ten minutes, please.'],
  2: ['Good. Now another.', 'Small. But I\'m counting it.', 'Better. I nearly said something true.', 'I heard that go all the way down.'],
  3: [
    'Oh. OH. I was about to do something awful.', 'I was about to call him. It can wait.', 'Sorry about the screaming.',
    'Thank you. That\'s the first time I\'ve said it this year.', 'You. You, I\'ll eat last.',
  ],
};
const FED_FISH = ['Fish. The old fisherman used to bring me fish.', 'You left the head on. You know how to treat a god.', 'It looked at me the whole way in.'];
const FED_COCONUT = ['Coconut. Mostly water. Like you.', 'You left the shell on. I like the shell on.', 'Another coconut. How local.'];
/** A meal gives the one who brings it a heart back. */
const FED_HURT = ['Good. Here, have some blood back. It\'s mostly yours.', 'You feed me, I mend you. That\'s called a hotel.', 'There. I like them fresh.'];
const FED_ALONE = ['{N} times. Nobody else even tries. Notice that?', '{N} meals. The others brought me their opinions.'];
const FED_OFTEN = ['That\'s {n} meals. You\'re my favourite. Tell the others.', '{N} meals. If I had friends, you\'d be a good size for one.', 'I\'d save you, you know. If I did that.'];
const FED_KILLER = ['Is this an apology?', 'I ordered something with shoes.', 'Lovely. And the main course?'];

const TURNING: Record<Mood, string[]> = {
  0: ['Full. Ask me anything. I might even be honest.', 'I feel generous. It won\'t last. Listen closely.'],
  1: ['I ate a sandal earlier. I\'m not proud.', 'Somebody once brought me soup. Just saying.', 'My stomach just said your name.', 'That noise was me. Don\'t be brave about it.', 'I had a dream about bread.'],
  2: ['Hungry again. I\'d stop believing me about now.', 'I get confused without food. Lefts, rights. Who\'s safe.', 'My memory goes first. Then my manners.', 'I\'d double-check me from now on.', 'Low on food. Low on honesty. Same shelf.'],
  3: ['I\'m going to scream. Nothing personal. It carries.', 'I asked nicely. You were there.', 'That\'s it. I\'m calling him.', 'No food? Then I\'ll talk to somebody who listens.'],
};
/** Its own man holds it: it cannot threaten to call him. It never gets hungrier into the first of these. */
const TURNING_KILLER: Record<Mood, string[]> = {
  0: [],
  1: ['I could eat. You could work.', 'That noise was me. It means go.'],
  2: ['Hungry again. Remind me what I keep you for.', 'I get confused without food. Faces. Places. Hurry.'],
  3: ['I\'m going to scream. They\'ll hear where you are.', 'Nothing yet? I\'ll scream until something comes.'],
};
/** It gives your place away with these. */
const YELL = [
  'OVER HERE. THIS ONE. THE WARM ONE.', 'I WILL TELL HIM YOUR NAME', 'WARM. SLOW. CARRYING A TOTEM.', 'HE LIKES IT WHEN YOU RUN', 'FRESH TODAY. OVER HERE.',
  'STOP HOLDING YOUR BREATH. HE CAN HEAR IT STOP.', 'I ATE THE LAST ONE THAT HELD ME', 'put your hand in my mouth. just to the wrist.', 'I KNOW WHICH FINGER YOU WOULD MISS',
  'he used to hold me too. look at him.', 'HE IS COMING. I ASKED HIM TO RUN.', 'you are softer than the others. i checked while you slept.', 'I HAVE COUNTED YOUR TEETH. I WANT THEM.', 'it is so quiet inside me',
];
/** The same, when there is somebody else to eat. */
const YELL_FRIEND = [
  '{name} is slower than you. i timed it.', 'GIVE ME {NAME}. I WILL LET YOU KEEP THE SHOES.', 'LEAVE {NAME}. HE CAN START WITH {NAME}.', '{name} would feed me. {name} would feed me you.',
  'trip {name}. nobody would know. i would know.',
];
/** Its man, when he carries it and lets it starve. */
const YELL_KILLER = [
  'YOU HAD A NAME. I ATE IT FIRST.', 'BRING ME SOMETHING THAT SCREAMS', 'I WILL FIND ANOTHER ONE. I FOUND YOU.', 'your hands. you still have two. why do you still have two.',
  'I DO NOT EAT EXCUSES', 'if they leave i will start on you',
  'I CAN HEAR THEM CHEWING. MY FOOD IS CHEWING.', 'you smell like dinner used to', 'ONE. JUST ONE. OR AN ARM.', 'who do you think is under the floor', 'THEY ARE LAUGHING AT YOU BY THE BOAT',
  'do you remember what you promised me', 'I WILL EAT THE MOON AND YOU WILL WORK IN THE DARK', 'your heart is very loud. it sounds full.', 'NOT TOMORROW. NOW.', 'i kept you for last. it is getting late.',
];

const TALK: Record<Mood, string[]> = {
  0: [
    'I like you. That has never helped anyone.', 'I could lift the mist. You\'d leave, though.', 'When I\'m full I almost miss them.',
    'I don\'t care who wins. I just like to be asked.', 'Stay. I do a lovely sunset. Did. I ate it.', 'You have a kind face. Keep it on.',
  ],
  1: [
    'They dug me up for the hotel lobby. I was going to be a fountain.', 'The hotel closed because of me. They told people it was damp.',
    'The mist is mine. It keeps the food in.', 'Everyone asks about the boat. Nobody asks how I am.', 'Does the moss make me look old?',
    'I know what you\'re thinking. I am not firewood.', 'I have a cousin in a museum. No appetite at all.', 'Eleven tours so far. You have the best shoes.',
  ],
  2: [
    'I haven\'t had a bite since the honeymoon couple.', 'I don\'t chase anybody. I have a man for that.', 'You\'d share with a friend. Am I not a friend?',
    'You had lunch. I can smell when.', 'I\'m only lying because I\'m weak.', 'Look at me. No, the mouth.',
  ],
  3: [
    'I\'ve started on the moss.', 'he can hear you swallow', 'I\'ve gone quiet. That\'s worse.', 'i can feel you deciding', 'You don\'t need both hands.', 'Which of you is slowest? Just curious.', 'I can count your bones from here.', 'Shh. I\'m listening to your stomach. It\'s full.',
    'I\'ve stopped being hungry. This is something else.', 'I ate the hotel\'s dog. Then I ate its name.', 'Hold me closer. No. Closer.',
  ],
};

const ABOUT_KILLER: Record<KillerLook, string[]> = {
  fisherman: [
    'He brought me a fish every night. Then one night, no fish.', 'He said the sea was empty. I said the village wasn\'t.',
    'He still lays the table. One plate. Mine.', 'He isn\'t cruel. He\'s catering.', 'He knew them all by name. He called them in for dinner.', 'He keeps the door open. In case they come home.', 'Forty people taught him to fish. Ask them how it went.', 'He whistles when he\'s sad. He\'s whistling now.',
  ],
  clown: [
    'Two shows a night. The hotel closed in spring. Nobody told him.', 'He isn\'t angry. He just wants you to stay to the end.',
    'I laughed once. He\'s been like this ever since.', 'He was good. That\'s the sad part. That\'s the only sad part.', 'He still sells tickets. To himself.', 'If he asks for a volunteer, look at your shoes.', 'He isn\'t chasing you. He\'s bringing you back in.', 'His audience is very well behaved. Don\'t look at their hands.',
    'The last person to boo him is in row two.', 'He took the job for one summer. To pay for a real one.', 'He never takes it off. There\'s nothing under it now.',
  ],
  hermit: [
    'He missed the last boat by a minute. He went back for his towel.', 'He came for a week. Breakfast included.',
    'He isn\'t wild. He\'s a guest.', 'He\'s packed. He\'s been packed for years.', 'He has eleven suitcases. He came with one.', 'He practises small talk. With the coconuts.', 'He was the polite one. He held the door for the others.', 'That\'s not a beard. That\'s eleven summers.',
  ],
  junkman: ['He was the hotel\'s handyman. Then he was the hotel\'s rubbish.', 'He keeps everything. Ask him about the last group.', 'If it rattles and nobody is holding it, that\'s him.', 'Kick it first. That\'s all I\'ll say. Kick it first.', 'Nothing on this island lies about loose. Think about that.', 'He never throws anything away. Or anybody.'],
};

/** What it says to its own man, when he is the one carrying it. */
const KILLER_TALK: Record<KillerLook, string[]> = {
  fisherman: [
    'You used to talk to me while you fished. I liked that.', 'Forty years of herring. You never asked if I liked herring.', 'You still wash the plate. There\'s nobody to see.',
    'Your brother told you to stop. Where is he now? Yes. Exactly.', 'Remember the sea? It had fish in it.', 'The nets came up empty. I only asked who lived next door.', 'You cried over the first one. Then you asked for seconds. For me.',
    'I have never once tasted your cooking. I just like it raw.', 'You used to fish for the village. Now it\'s the other way round.', 'Your boat has a name. It was hers. Don\'t think about it.',
  ],
  clown: [
    'Do the one with the hammer. Oh, you are.', 'They used to laugh before you got close.', 'They laughed once. You\'ve kept the tooth.', 'One man came. You did the whole show for his coat.', 'You wrote to the hotel. I ate the letters.', 'You were funny once. A Tuesday.', 'I still have your reviews. I ate the critic.',
    'Somebody clapped once. It was a shutter. You bowed.', 'Your mother came to a show. She left at the interval.', 'You could wipe the smile off. No. You couldn\'t.', 'Matinee at two. Same crowd. They never leave.', 'I\'d clap. You know I would.',
  ],
  hermit: [
    'Your room\'s still paid until Sunday.', 'You smell of holiday.', 'Your office rang. I said you\'d left. You had.',
    'Still got the towel? Was it worth it?', 'You send no postcards. I check.', 'One minute. You\'d be a grandfather by now.',
    'They looked for you for two days. It rained on the third.', 'You\'ve told me about your car eleven times.', 'The first summer you still shaved.', 'Someone else has your desk. And your mug.', 'You liked the last ones. They still tried to leave.',
  ],
  junkman: ['You still smell of the shed.', 'They asked you to fix the boat. You kept the bits.', 'Forty years of screws. You\'ve named some.', 'You make a lovely battery. I nearly picked you up.', 'Nobody ever bent down for you before. Now they all do.', 'Your knees are the only thing you never mended.'],
};

/** The first time it is carried into a place. Two each, so the next match differs. */
const PLACE_TALK: Record<string, string[]> = {
  'Old Dock': ['That\'s your boat? Oh no.', 'People leave from here. They get as far as the mist.'],
  Campfire: ['Everyone sits here the first night. There\'s more room on the second.', 'Not near the fire. I\'ve told you.'],
  Lighthouse: ['It brings boats in. I kept it for that.', 'I had them turn it off. Then on again. For company.'],
  'Fishing Village': ['Forty people lived here. I was very well looked after.', 'Don\'t sit at the table. It\'s laid for me.'],
  Circus: ['I had a season ticket. I was the only one.', 'Don\'t clap. He\'ll start again.'],
  'Old Hotel': ['My lobby. That\'s my spot, there. Where the hole is.', 'Four hundred beds. Nobody sleeps here twice.'],
  'Radio Tower': ['They called for help. I answered.', 'They rang the coastguard. Lovely voice, I\'ve been told. Mine.'],
  'Cargo Ship': ['She brought the toilet paper. Then she didn\'t.', 'Pull her rope. Then don\'t be there.'],
  Observatory: ['He wanted to see everything. He saw me.', 'Have a look at him. He\'ll look back.'],
  Ruins: ['The people who made me. Small, but there were lots of them.', 'They built all this so I\'d stay calm. Look how that went.'],
  'Palm Grove': ['Coconuts. That was a hint.', 'You could just shake one. I\'ll wait.'],
  Hospital: ['Nobody got better here. They got quieter.', 'The food ran out. Then there was me.'],
  Volcano: ['My mother. Don\'t stare.', 'She went off once. I\'ve never let her forget it.'],
  Swamp: ['Walk slower. It likes that.', 'There\'s a tour guide in here somewhere.'],
  'Beach Club': ['Happy hour. I was happy. It took an hour.', 'The barman made me a drink once. Then he made me a barman.'],
  'Giant Totem': ['That\'s me. Not to scale. I\'m bigger.', 'They bring it hats. I get coconuts.'],
  Shipwreck: ['The last tour. Same company as yours.', 'This one nearly made it. I said nearly.'],
  Campground: ['Tents. You people come wrapped.', 'One of them never checked out. Mind the old tent.'],
  Temple: ['I had a priest here. He fasted. I didn\'t.', 'Shoes off. It\'s easier for me.'],
  Chapel: ['They prayed for me to stop. I was flattered they called.', 'Wrong god. Right island.'],
  Waterfall: ['Fresh water. You\'ll want to rinse. For my sake.', 'The water covers the screaming. Some of it.'],
};

/** It turned red up there. For the first things it says after that. */
const MOON_TALK = [
  'I can see all of you from up here.', 'The sea has gone red. That\'s me, smiling.', 'Somebody isn\'t going home. I\'ve narrowed it down.', 'Hold me up. I want to watch.',
];
/** When they walk to where it sent them. */
const KEPT_WORD = ['See? I\'m not a monster. I\'m a god.', 'Told you. Look down.', 'The {part}\'s here. I\'m as surprised as you are.'];
const BROKE_WORD = ['Not here? How odd.', 'That was a lie. I was hungry. We\'ve both learned something.', 'I said it was here. I say all sorts.', 'Not the {place}? Then that was last year.'];

const FRIEND_NEAR = [
  '{name} keeps looking at me. Say I\'m taken.', 'Is {name} always this slow? Asking for a friend.', '{name} smells of coconut. I\'m in agony.',
  'Ask {name} what\'s for dinner. Watch the face.', 'I\'d swap you for {name}. Nothing personal.', '{name} breathes a lot. Have you noticed?',
];

/** It remembers. What the one holding it did, and who is missing. {place} and {name} are true. */
const RECALL = {
  eaten: ['I can still hear {name}. From the inside.', '{name} says hello. {name} says run, actually.', '{name} was my favourite. Don\'t tell {name}. Oh, you can\'t.', '{name} left you a shoe. It\'s all I could spare.'],
  savedBy: ['{name} came back for you. I wouldn\'t have.', '{name} picked you up. I\'d have picked your pockets.'],
  saved: ['You went back for {name}. I had a napkin on.', '{name} would be dinner now. You did that. To me.'],
  left: ['{name} is still lying there. I\'m not judging. I\'m salivating.', 'Are we not going back for {name}? No? Good.'],
  bonked: ['You hit him with a coconut. He hasn\'t stopped talking about it.', 'That coconut was food. You threw food. At staff.'],
  hid: ['You hid for a long time. I heard you humming.', 'I know where you hid. It smells of you.'],
  fitted: ['You fitted the {part}. I saw. I see everything. I sulked.', 'You put the {part} in so gently. You never hold me like that.'],
  threw: ['I still have the dent. From when you threw me.', 'You throw like someone who will be sorry.'],
  downed: ['You fell over at the {place}. I replay it sometimes.', 'He had you at the {place}. I\'d put the water on.'],
  starved: ['You\'ve carried me for ages. Not one crumb. Not one.', 'You haven\'t fed me tonight. I\'ve made a list. It\'s you.'],
};

/** Small things for people who are not holding it. One when they have heard nothing for a while. */
const WHISPER = {
  carrying: ['You\'ve carried that a long way. In a circle.', 'That looks heavy. He runs with nothing in his hands.', 'I can hear the {part} rattle from here. So can he.'],
  unmet: ['We haven\'t touched. I\'m the heavy one.', 'You haven\'t held me yet. I\'m not upset. I\'m writing it down.', 'I know where things are. I\'m the big one with the teeth.', 'A coconut buys you a true answer. Think about it.', 'Your friends talk to me. You just talk about me.', 'I\'m on your side. Sometimes.'],
  unhurt: ['Not a scratch on you. He\'s noticed.', 'You\'ve been very quiet. I like quiet. It carries.'],
  hurt: ['You\'re limping. It\'s a lovely rhythm.', 'You\'re leaking. Don\'t worry. He\'ll find you.'],
  any: ['The mist has got closer. You haven\'t noticed.', 'You passed somebody just now. They didn\'t wave.', 'Check your boat. No reason.', 'Your hotel called. It wants to know what you taste like.'],
};
const FIXER = [
  'You fixed it. I was fond of that hole.', 'Very handy. The last handyman was delicious.', 'You did that with your own hands? Show me the hands.', 'I heard a click. I don\'t like clicks.',
  'Tight fit. The last tour lost a thumb in there.', 'That took Dave a week. And he was lying.',
];
const FIXER_FIRST = ['One part. Beginner\'s luck.', 'One part. Don\'t get attached.', 'You found one. The sea is still very wide.', 'One part. It\'s still mostly a hole.', 'That\'s a start. The last tour had a start.', 'One in. I\'ve moved dinner forward.'];
const FIXER_MORE = ['Another part. You\'re taking this personally.', 'You again. Do you ever sit down?'];
/** Its own helper, mending the boat. */
const TRAITOR_FIX = ['You\'re mending it. Wrong side.', 'You put that in? For show, I hope.', 'Very convincing. Too convincing.', 'Pick a side. I picked mine.'];
const REFIT = ['Same {part}. Same hole. I could watch this all night.', 'That one again? I\'d count your friends.', 'Back in it goes. Somebody here will be so disappointed.'];
const FIXER_RISEN = ['You were dead. Now you do engines.', 'I spat you out for this?'];
const READY = ['It works? Who told you how?', 'There. A boat. Now try leaving in it.', 'It\'s fixed. Somebody tell the ones who aren\'t.', 'That\'s all of it. I counted twice, hoping.', 'It floats. I checked. I was hoping.', 'It\'s mended. Now you only have to reach it.', 'A whole boat. Dave\'s lot tried to row a door.', 'Go on, then. Pull the string. He\'s listening for it.'];
const READY_KILLER: Record<KillerLook, string[]> = {
  fisherman: ['The boat works. Remember what I ate last time.', 'They\'ve mended it. You never could keep a catch.'],
  clown: ['They\'re leaving before the finale. Before the FINALE.', 'Somebody\'s fetching their coat. You know what to do about coats.'],
  hermit: ['A boat. You waited eleven summers. Sink it.', 'There\'s your boat. There\'s no room on it. There never was.'],
  junkman: ['The boat\'s whole. They didn\'t need you for it. They never did.', 'Every part is in. So there\'s one part too many. Hello.'],
};
const BONKED = [
  'Right on the nose. He\'ll want to discuss it.', 'You hit him. With my dinner.', 'He fell over. He\'ll be so embarrassed. Run.', 'Good arm. I\'ll save it for last.',
  'You threw away food. I felt that.', 'He felt that. He\'s remembering your face.', 'Ha. Again. No, run. Then again.', 'That was a starter. He\'ll want the main course.', 'You threw it like you meant it. He noticed that too.', 'He wasn\'t expecting that. Neither was I.', 'He\'s limping. It suits him.', 'You hurt his feelings. He only had the one.', 'He\'ll need a minute. You\'ll need two.', 'I taught him everything except ducking.',
];
/** Everybody else is gone. */
const LAST = ['Only you left standing. I\'ll be brief. So will he.', 'Just you now. I\'ll try to make you last.'];
const TWO_LEFT = ['Two left. I\'ll use the small table.', 'Two of you. He only has to be faster than one.'];
/** It is leaving with them. */
const SAILING_WITH = ['I\'m coming too. I packed nothing.', 'Which of you snores? We\'ll be sharing.', 'Hurry up. I\'ve never been anywhere.'];
const SEATED = ['Sit at the front. He swims.', 'Sit down. Don\'t look at the trees.', 'You\'re on it. Now stay on it.', 'Mind the wet seat. That isn\'t water.', 'Life jackets? They\'re under the last tour.', 'Shh. Boats this small tip over when people cheer.', 'You sat down. He\'s just stood up.'];
const TEN = ['Any second now. He\'s counting too.', 'Nearly off. Look at the beach. Is that him?', 'Nearly off. Somebody always goes back for a towel.'];
/** The traitor hears that the boat is ready, too. */
const READY_TRAITOR = ['I gave you one job. It\'s floating.', 'They did it. While you were being nice to them.', 'It\'s finished. So are you, unless something falls off.', 'It works. That\'s the one thing I asked you not to let happen.'];
const FAREWELL_GHOST = ['They\'re waving. Not at you.', 'There they go. You can have their beds.'];
const TEMPT_KNOWN = ['They know. Smile anyway.', 'They know. Walk faster.', 'Nobody will sit next to you now. More room.'];
/** The first three of the night, in order. */
const TALLY: Record<KillerLook, string[]> = {
  fisherman: ['One plate.', 'Two. Set them facing the sea.', 'Three. You haven\'t sat down once.'],
  clown: ['One in the front row.', 'Two. That\'s a crowd.', 'Three. Do the encore.'],
  hermit: ['One. Finally, a neighbour.', 'Two. You can play cards.', 'Three. It\'s nearly a holiday.'],
  junkman: ['One for the shelf.', 'Two. You\'ll need another shelf.', 'Three. That\'s a set.'],
};

// --- Hints ---------------------------------------------------------------------------------------------------
// The calmer it sounds, the likelier it is true.

const PART_HINT: Record<Mood, string[]> = {
  0: [
    'The {part} is by the {place}. You may thank me.', 'Try the {place}. I\'d take the {part} if I had arms.', '{Part}. {Place}. No charge.',
    'I watched them drop the {part} near the {place}.', 'For you? The {part} is at the {place}.', 'The {place}. There\'s a {part} there with your name on it.',
  ],
  1: [
    'I may have seen a {part} by the {place}.', 'The {part}? {Place}. Bring a snack back.', 'Somebody left a {part} at the {place}. Tourists.',
    'If I wanted a {part}, I\'d try the {place}.', 'There\'s a {part} at the {place}. There\'s also food there. Hint.', '{Place}. {Part}. Coconut. In that order.',
  ],
  2: [
    'The {part} is at the {place}. Or it was. Food?', '{Part}. {Place}. Bring lunch.', 'Fine. {Part}. {Place}. Probably.',
    'I\'d remember where the {part} is if I\'d eaten. {Place}?', 'The {part} rolled off to the {place}. Things roll.',
  ],
  3: ['{PLACE}. {PART}. RUN.', 'the {part} is at the {place} the {place}', 'I ate the {part}. No. I didn\'t. {Place}.', '{Place}. I can taste the {part} from here.'],
};
export const BEHIND = ['Don\'t turn round. He\'s enjoying this.', 'Stop breathing.', 'He can see your lantern.', 'Left. No. Run.', 'Put me down and pick a direction.', 'He\'s right there. Say hello.'];
const ALL_CLEAR = ['All quiet. Sit down a minute.', 'He\'s miles away. Sing something.', 'That noise behind you is me. Probably.', 'Nobody here but us. Rest your legs.', 'You\'re safe. Take your time.'];
const DEAL_HINT = {
  yes: ['I offered one of you a deal. I got a yes.', 'One of you talks to me at night.', 'Somebody here doesn\'t want that boat fixed.', 'One of your friends has excellent manners. And a contract.'],
  no: ['Your friends are all honest. It\'s so boring.', 'Nobody has sold you out.'],
};
/** True: this person never took the deal. A lie: this is the one who did. */
const CLEARED = ['{name} is fine. Dull, but fine.', '{name} has no deal with me.', 'You can trust {name}. How boring.'];
const POCKET = ['{name} has the {part}. Has {name} mentioned it?', 'Ask {name} where the {part} is. Watch the hands.', '{name} is carrying the {part}. Not towards the boat, I think.'];
const PREY: Record<Mood, string[]> = {
  0: [
    'Someone tasty by the {place}. Go on.', 'I smell sunscreen at the {place}.', 'They\'re at the {place}. Being brave. It\'s adorable.',
    'The {place}. Take your time. They\'re lost.', 'I\'d look round the {place}. I\'d look slowly.', 'One at the {place}. Humming, to stay calm.',
  ],
  1: [
    'Someone is whispering near the {place}.', 'The {place}. One of them. Out of breath.', 'There\'s a lantern by the {place}. Poor thing.',
    'Flip-flops. The {place}. Hurry.', 'Somebody just tripped at the {place}. I felt it.', 'A nice slow one, by the {place}.',
  ],
  2: [
    'The {place}. Bring me something. Anything with a pulse.', 'I hear knees. {Place}.', 'Somebody\'s at the {place}. Or a goat. Bring me the goat.',
    '{Place}. Less walking, more hitting.', 'One at the {place}. I\'m wasting away here.', 'I think the {place}. I can\'t think. {Place}.',
  ],
  3: ['{PLACE}. MEAT.', 'the {place} the {place} the {place}', '{Place}. Don\'t play with it this time. BRING IT.', 'WARM. {PLACE}. GO.', 'something at the {place} still has all its fingers'],
};
/** Hitting a chain, and pulling at a stuck propeller. */
const CLANG = ['Louder. I don\'t think he heard.', 'That lock is older than Dave. So is his hand.', 'Ding dong. Dinner.', 'You knock very politely.', 'That\'s the dinner bell, you know.', 'Hit it again. I felt that in my teeth.'];
const PULL = ['Pull. Think of home.', 'Pull harder. It\'s only rust and Dave.', 'Two people would be quicker. Have you got two people?', 'It moved. Or your back did.', 'Dave pulled on that for a day. Then something pulled Dave.', 'Lift with the legs. While you have them.'];
/** It takes pity on a lost group, but only halfway: true, never plain. Each points to something one can see or hear there. */
export const RIDDLE: Record<string, string> = {
  'Old Dock': 'Where you wanted to leave from.', Campfire: 'Around the big fire.', Lighthouse: 'Under the big light.', 'Fishing Village': 'Where huts smell of fish.',
  Circus: 'In the big silent tent.', 'Old Hotel': 'Rooms free. No guests.', 'Radio Tower': 'Under the mast that crackles.', Observatory: 'Under the dome, with the stars.', 'Cargo Ship': 'In the iron ship with the horn.', Ruins: 'Among my broken walls.', 'Palm Grove': 'Under the palms. Duck.',
  Hospital: 'Where nobody got better.', Volcano: 'Where the ground is still cooking.', Swamp: 'Somewhere it squelches.', 'Beach Club': 'At the bar by the beach.', 'Giant Totem': 'Under my big chin.',
  Shipwreck: 'In the creaking wooden ship.', Campground: 'Between the little tents.', Temple: 'Torches. And my altar.', Chapel: 'Somewhere with pews.', Waterfall: 'Where the water roars down.',
  'locked house': 'In the house I locked.',
};
/** Where a part lies, in words. The locked house stands on no list of places, and the nearest one that does is a walk away from it. */
export const placeOf = (part: Vec2): Place => {
  const lock = LOCKS.find((l) => inCage(l, part));
  return lock ? { name: 'locked house', x: lock.x, z: lock.z, flat: lock.r } : nearestPlace(part);
};
const HALF = [
  '{Part}. {Riddle} Now you owe me lunch.', 'On the house. {Part}. {Riddle}', '{Part}. {Riddle} The rest costs a coconut.', 'You\'re all lost. {Part}. {Riddle}',
  '{Part}. {Riddle} I\'ve said too much.', '{Riddle} That\'s where. {Part}.', 'Free, because I\'m bored. {Part}. {Riddle}', '{Part}. {Riddle} Even Dave worked that out.',
];
const FREE = [
  '{Place}. {Part}. I\'m embarrassed for us.', '{Part}. {Place}. Write it on your hand. I\'ll find it later.', 'The {part} is at the {place}. I\'ll put it on your bill.',
  'Fine. {Place}. {Part}. Next one costs a finger.', '{Part}: {place}. I can\'t make it any smaller.',
];
/** Somebody took it out of the boat, so it is lost for the second time. */
const FREE_AGAIN = ['The {part}\'s at the {place} now. It had help.', '{Place}. {Part}. It didn\'t walk there.', 'Still no {part}? {Place}. I\'m taking notes.', '{Part}. {Place}. Still. I\'m looking at it.', 'The {part} moved. It\'s at the {place}. It didn\'t ask me.'];
/** It has said where twice. */
const KNOWN = ['You know where it is. So do I. One of us has legs.', 'I\'ve told you where. I don\'t do it for the exercise.', 'I\'ve said where. Use the legs. I would.'];

// --- What happens to people ------------------------------------------------------------------------------------

const DOWN_HEARD = [
  '{name} has stopped. That\'s never a good sign.', '{name} is lying down. You could help. Or you could feed me.', 'Hear that? {name}. Nice clear voice.', 'Something happened to {name}. He happened.', 'Oh, {name}. And with those shoes.',
  '{name} found him. Well done, {name}.', 'That\'s {name}. You have about forty seconds to care.', 'He\'s busy with {name}. This is your chance to be awful.', '{name} zigged.', 'Was that {name}? It was a bit {name}.', 'One flip-flop just landed. {name}\'s, I think.',
];
const DOWN_SELF = ['That was the running part. This is the lying part.', 'Breathe quietly. He\'s proud of that one.', 'Stay there. I mean it as advice.', 
  'Lie still. He might think you\'re luggage.', 'Somebody might come. This is my favourite part.', 'You\'ve gone a lovely colour.', 'Don\'t get up. I mean, you can\'t.',
  'Call for help. Quietly. No, that won\'t work either.', 'Don\'t look up. He hates that.', 'Forty seconds. I\'ve counted it before.', 'You ran beautifully. Up to a point.', 'Someone will come. Or he will. Someone.',
];
const UP_SELF = [
  'Back already? I\'d started a sauce.', 'You owe {name} one.', 'He hates it when they do that.', 'Up again. {name} has ruined my evening.',
  'Try it again without the falling.', '{name} put you back together. Mostly in order.', 'You stood up. Bold. He\'s still there.', 'Same legs? Good luck.', 'That was your rehearsal.',
];
const UP_FRIEND = [
  'That was kind. Kind ones are slower.', 'You saved {name}. Ask what {name} would have done.', 'Good hands. I\'ll want those later.',
  'He heard that. He heard all of that.', 'You put {name} back. {name} was resting.', 'A hero. The last one is a hat now.', 'Lovely. Now there are two of you, not running.', 'You\'ve got {name} on your shirt.', 'Look at you. Medical.',
];
const COUNT = [
  '{name}\'s lantern went out.', '{name} won\'t be needing the return ticket.', 'It got quieter. That was {name}.', 'There were {n}. Say goodbye to {name}.', 'Nobody look for {name}.',
];
/** The second one and after. */
const FRESH = ['Another lantern out. {name}.', '{name} too. Can you hear how quiet it is?', '{name} stopped answering.', '{name}. I\'ll keep the hat.', 'Don\'t answer if it sounds like {name}.', '{name}, then.', 'And {name}.', '{name} went down easily.'];
const GHOST_SELF = ['You went quickly. I was hardly sitting.', 'Your flip-flops are still walking. Never mind.', 'You tasted of sunscreen.', 'You\'re staying, then.', 'Welcome. Dinner was you.', 'Don\'t be upset. You\'re in good company. And in me.', 'I saved your sunglasses. They were crunchy.', 'You\'re in the mist now. Wave. Nobody waves back.', 'A bit chewy. I blame the gym.', 'There. Now you don\'t need a boat.'];
const GHOST_LATER = ['Look at them run. Remember running?', 'They\'ve stopped saying your name.', 'You can go anywhere now. Except home.', 'The last ones are here too. They\'re shy.', 'They have your lantern now. It suits them.', 'It\'s not so bad. You\'ve stopped being cold.'];
/** How a ghost comes back: scare him while he is after a friend. */
const HAUNT_HOW = ['Scare him near a friend {n} times and you live again.'];
const BOOED = ['He jumped! Again. I\'ll owe you a leg.', 'Oh, he hated that. Do another.', 'That was worth a toe. Keep earning.', 'He screamed. He\'ll say he didn\'t.'];
/** What the dead need to hear. The rest of what is said to them is small talk. */
export const deathJoke = (text: string) => GHOST_SELF.includes(text) || DEAL_GHOST.includes(text);
export const helpsGhost = (text: string) => BOOED.includes(text) || text.startsWith(HAUNT_HOW[0].split('{n}')[0]);
const BOOED_KILLER = ['That was nobody. You made sure of it.', 'You jumped. I saw you jump.', 'Ignore that one. We\'ve finished with it.'];
const RISEN_BOO = ['You frightened him. So I\'ve put you back. Run.', 'Fair\'s fair. You scared him, you get legs.', 'He hasn\'t slept since you died. Have another go.'];
const FITTED = ['You\'re leaving? You just got here.', 'I preferred it broken.', 'That boat has sunk before, you know.', 'You\'re mending it. In front of me.', 'Lovely work. Now sit down and miss it.'];
const FITTED_KILLER = ['They\'re mending it. I thought you should know.', 'One hole fewer in that boat. Make one.', 'I heard a click. Dinner is getting organised.', 'Hear that? Someone\'s going home.', 'I liked that boat broken. So did you.'];
const TAKEN = ['It wasn\'t me. No legs.', 'Someone took it back. I love this one.', 'Ooh. One of you is awful.'];
/** Not who: he learns no more than everybody reads. */
const TAKEN_KILLER = ['One hole more in that boat. I love this one.', 'They had it in. Now it\'s out. How nice for us.', 'That boat is broken again. I didn\'t lift a finger. No fingers.'];
const ENGINE = ['What\'s that noise? Are you leaving?', 'He can hear that. The whole island can hear that.', 'Turn that engine off. I was mid-sentence.'];
const ENGINE_KILLER = ['That\'s an engine. RUN.', 'Hear it? That\'s dinner, leaving.'];
const ENGINE_HERMIT = ['That\'s the sound. The one from last time.'];
const SAILING = ['Send a postcard. I\'ll eat it.', 'I\'ll tell the next ones you said hello.', 'Wait. Take me with you.', 'You\'ll be back. The brochure is very good.', 'Go, then. I\'ll just be here. In the dark. Again.', 'You forgot something. Me.'];
const ABOARD = ['I\'ve always wanted to see a hotel that\'s open.', 'Is there a buffet where we\'re going?', 'Window seat, please.', 'How many people live where you live?'];
const MOON = ['I was polite for {n} minutes.', 'Dinner is late. So I\'ve turned the lights red.', 'I\'ve made him faster. You had coconuts. You had time.', 'Red. That\'s how hungry I am.', 'The kitchen closes soon. I\'ve told him to hurry.'];
/** What the moon means to each of them. */
const MOON_BY: Record<KillerLook, string[]> = {
  fisherman: ['The tide\'s gone out. It didn\'t want to watch.', 'He\'s stopped laying plates. He\'s just bringing the table.', 'One night there was no fish. It was red like this.'],
  clown: ['Second show. No interval.', 'He\'s locked the doors. On an island. Think about that.', 'The lights went red for the finale. You\'re in it.'],
  hermit: ['Eleven summers he waited nicely. Not tonight.', 'He\'s heard about your boat. He\'d like a word.', 'It was red the night his boat left, too.'],
  junkman: ['The shed door\'s open. It\'s never open.', 'He\'s stopped sorting. He\'ll take anything now.'],
};
/** For those who are down or gone: they get to see what became of the others. */
const NEARLY: Record<KillerLook, string[]> = {
  fisherman: ['He\'ll set you a place. It\'s me who eats.', 'He\'s sorry. He says it every time. Listen for it.'],
  clown: ['He\'s keeping you a seat. You won\'t need your hands.', 'Smile. He only stays for the ones who don\'t.'],
  hermit: ['He only wants company. He\'s bad at it.', 'He\'ll carry your bag. He has eleven of them.'],
  junkman: ['He\'ll find a use for you. He always does.', 'You bent down. Everybody bends down.'],
};
const AFTER: Record<KillerLook, string[]> = {
  fisherman: ['The whole village is in here. They still smell of fish.', 'He never eats. He just watches me do it.', 'His brother is next to you. Don\'t bring it up.'],
  clown: ['Good seat, that one. Everybody stays in it.', 'He bows to the empty chairs. They aren\'t empty.', 'The hotel manager is here. He says sorry about the clown.', 'He practises the laugh. That\'s the part I can\'t sleep through.', 'He knows every name in the audience. He made them up.'],
  hermit: ['There are eleven suitcases in that tent. One is his.', 'He used to be the nice one. Ask anybody in here.', 'He waves at every boat. Then he sinks it.'],
  junkman: ['He\'s labelled us. I\'m under miscellaneous.', 'He means to mend everybody. One day.', 'It\'s tidy in his shed. That\'s the worst of it.'],
};
/** The moon comes even when it has been fed all night. */
const MOON_FULL = ['This isn\'t hunger. This is dessert.', 'I ate, thank you. He hasn\'t. Run.', 'Nothing personal. I just like it red.', 'Somebody fed me tonight. I\'m doing it anyway.'];
const MOON_KILLER = ['The kitchen\'s yours. Lock it behind you.', 'I\'ve turned the night up. Run.', 'No more waiting. Bring me all of them.', 'You waited so nicely. Now don\'t.', 'I\'ve turned it up. Run like you used to.'];
const REVEAL = ['There. On your map. Go.', 'You\'re slow tonight. Look, there\'s one.', 'I\'m not supposed to help. There.', 'That one\'s limping. No? Give it time.', 'Do I have to do everything? There.', 'Look at your map. Look at it.', 'I heard one. I\'ve drawn you a dot.', 'You walked right past them. There.', 'Fine. I\'ll look. You hit.', 'Somebody has a warm lantern. There.'];
/** The same, in his own terms. */
const REVEAL_BY: Record<KillerLook, string[]> = {
  fisherman: ['Something\'s biting. There.', 'That one has your brother\'s coat. There.', 'They ate at your table. There.', 'One slipped the net. There.', 'Cast over there. Trust me.', 'The sea\'s empty. That spot isn\'t.'],
  clown: ['Someone\'s sneaking out of your show. There.', 'Empty seat. And there\'s who it belongs to.', 'That one hasn\'t clapped. There.', 'That one has the critic\'s hat. There.', 'A latecomer. Show them in.'],
  hermit: ['Someone\'s leaving without saying goodbye. There.', 'A visitor. Go and say hello. Hard.', 'That one has your sort of hat. There.', 'Somebody\'s taken your sunbed. There.', 'Footprints. Not yours. There.'],
  junkman: ['Something\'s lying about over there. There.', 'That one\'s still in good condition. There.', 'Spare parts. Walking. There.', 'Somebody left that one out. There.'],
};
const CAUGHT: Record<KillerLook, string[]> = {
  fisherman: ['A good one. Don\'t throw it back.', 'That\'s better than fish.', 'See? The sea does provide.', 'Lay another plate.', 'Your brother would have let that one go.', 'You said grace. You still do that. For whom?'],
  clown: ['Front row. Very good.', 'They loved it. They fell over.', 'Hold for applause. There isn\'t any. Hold.', 'Again! Do the falling one again!', 'Now sit them with the others.', 'That\'s the manager\'s old seat. Good.', 'Straighten the hat. It\'s a photograph for them.'],
  hermit: ['That one won\'t be catching a boat.', 'Good. Company for breakfast.', 'Put their suitcase with the others.', 'Show them the good beach.', 'Another one who won\'t need a towel.', 'Ask them what year it is. Then don\'t listen.', 'They had a return ticket. So did you.'],
  junkman: ['That\'ll come in handy.', 'Don\'t throw the box away.', 'Put it with the others. By size.', 'A bit dented. Still good.', 'You\'d have paid money for that one.'],
};

const BIT = ['He\'ll limp. You run. That\'s the whole plan.', 'I bit him. Don\'t get used to it.', 'I bit him for you. That was my lunch. I\'ll want another.', 'He tastes awful. And now I\'m hungry again.', 'You\'re welcome. I\'m empty now. Fix that.'];
const BITTEN = ['That was my mouth, not my opinion.', 'You put your hand where the food goes.', 'They asked nicely. With food.', 'I bit you. We\'ll get past it.', 'Sorry. Reflex. They feed me.'];
const COUGHED = 'Everybody heard that. Everybody.';
const HONKED = ['That was not a coconut.', 'He does that to everyone. It never gets old. You might.'];
const HONKER = ['Somebody found your little joke.', 'They fell for it. I nearly laughed.'];
const SNARED = ['That\'s his string. He tied it to find the way home.', 'He knots those himself. He has the evenings.', 'Wriggle. Quickly. He\'s on his way.'];
const SNARER = ['Your string moved.', 'Something\'s in the string. Go and see what you\'ve got.'];
const RISEN = ['I read the reviews. You get one more go.', 'Out you come. You tasted of worry.', 'You were undercooked. Go again.', 'I\'m spitting you out. Run.', 'Up. I want to eat you twice.', 'You can have your legs back. For now.'];
/** Friends can pick each other up, and throw each other. */
const LIFTED = ['{name} has you. It\'s like being luggage, but sadder.', 'Up you go. {name} is saving you. Or feeding me.', 'Carried. Like me. Now you know.'];
const TOSSED = ['{name} threw you. I\'d remember that.', 'You flew. Briefly. {name} looked pleased.'];
const SECONDS = ['{name}, twice. I\'m being spoiled.', '{name} again. Reheated.', 'Seconds.', '{name}. Leftovers.', '{name} came back for this.'];
const CAUGHT_OUT = ['They saw. Say it was a joke. Laugh first.', 'Well. I\'d deny it.', 'You were caught. I never met you.', 'Dave lasted longer.'];
/** Never says who. Whoever knocked them down saw it; nobody else is told. */
const CAUGHT_HEARD = ['Somebody had a contract with me. Had.', 'I was going to tell you. Eventually.', 'One of you is walking funny. Ask why.'];

// --- The traitor -------------------------------------------------------------------------------------------------

const TEMPT = [
  'They trust you. It\'s adorable.', 'Carry something. You look guilty.', 'If you feel bad, that\'s normal. It passes. Ask the hermit.',
  'There\'s one seat on my boat. Still yours. So far.', 'You could still help them. I\'d understand. I\'d remember.', 'Dave said yes faster.',
  'Get lost with one of them. It\'s romantic.', 'You\'re doing very well. Horribly well.',
];
/** Instead of those, while they still owe him. */
const TEMPT_OWED = ['I gave you mine. I\'m still waiting for yours.', 'No hurry. Well. That boat leaves at some point.', 'Dave was late, too. He\'s still here.'];
const TEMPT_PARTS = ['{N} fitted. Boats sink for less.', 'Every part they fit, your seat gets more company.', '{N} in the boat. That\'s {n} too many.', 'That boat is looking healthy. Do something.'];
const TEMPT_ALONE = ['Nobody\'s watching. Take one.', 'Just you and the boat. Think of it as tidying.'];
const TEMPT_WATCHED = ['Not now. Somebody\'s near.', 'Smile. You\'re being looked at.'];
const STOLE = ['Lovely. Now cry a bit.', 'Say you were admiring it.', 'Hide it somewhere sad.', 'Look at you. One hand on the boat, one on their backs.', 'Good. Now help them look for it.', 'Beautiful. Look shocked.', 'Oh, you\'re better than Dave.'];
/** A friend goes down soon after they told him where that friend was. Nobody else hears it, and there is still time to go back. */
const SOLD_DOWN = ['Hear that? That was {name}. That was you.', '{name} is down. You said where.', 'There goes {name}. You could still pick them up. I won\'t tell.'];
const DEAL_DOWN = ['I did tell him. He said he\'d think about it.', 'He asked if you were mine. I said who?', 'That\'s not in the contract. There isn\'t a contract.', 'Lie still. Look like the others. You\'re good at that.', 'He doesn\'t know about our deal. I forgot to say.', 'Ah. Yes. I never told him about you.'];
const DEAL_SAVED = ['Saved by {name}. After everything you\'ve planned.', '{name} saved you. That\'ll sting later.', '{name} picked you up. You. Think about that.'];
const DEAL_GHOST = ['You got a seat. It\'s in here.', 'I kept my word. I said you wouldn\'t be left with them.', 'About our deal. It was verbal.', 'One seat, I said. I never said whose.'];

// --- What the last tourists wrote --------------------------------------------------------------------------------------

/** Each killer's own four pages. The last one hangs where he lives. */
const DIARY: Record<KillerLook, { home: string; pages: string[] }> = {
  fisherman: {
    home: 'Fishing Village',
    pages: [
      'They dug something up at the hotel. It was hungry. I had fish.', 'It says thank you now. My brother says stop.',
      'My brother went out for bait. I told it which way.', 'It likes them warm. I have bought more plates.',
      'No fish today. It asked what else I had.', 'The village is very quiet. It said thank you.',
    ],
  },
  clown: {
    home: 'Circus',
    pages: [
      'Two shows tonight. Manager says it\'s only a slow season.', 'Hotel dark today. Nobody said why. Show at eight.',
      'Day nine. The band has gone. I do all the clapping.', 'The stone head laughed at my act. First one in weeks.', 'I asked it for a full house. It asked for the tickets.',
      'One in the audience. He got his coat. I locked the door.', 'Full house! Nobody clapped. I have fixed their hands.',
    ],
  },
  hermit: {
    home: 'Campground',
    pages: [
      'Went back for my towel. Boat left. Next one\'s tomorrow.', 'Day 19. The stone head says tomorrow too. We get on.',
      'Found a suitcase my size. Wore his shirt to dinner.', 'Practised saying hello. Out of practice. Out of voice.',
      'Day 340. Still packed.', 'A boat came! I hid the propeller. They can wait with me.',
    ],
  },
  junkman: {
    home: 'Fishing Village',
    pages: [
      'Hotel wants a new pump. I said I have one somewhere.',
      'The stone head wants something fresh. I only have spares.',
      'They left a boat. I have put it where I can find it. In pieces.',
      'Somebody came for the battery. I had to lie very still.',
      'Day 212. I am between the kettle and the oars. Nobody looks.',
    ],
  },
};
/** The tour before yours. Dave took the deal. */
const LAST_TOUR: Record<string, string[]> = {
  'Old Dock': ['Boat\'s gone. Dave\'s gone. Dave\'s bag is still here.'],
  Campfire: ['Sat here all night. Counted us. One too many.', 'Dave tells good stories. None of them have an end.', 'If it says you\'re its favourite: it said that to Dave.'],
  Lighthouse: ['I can see our boat from here. Someone is waving. We are all up here.', 'Lit it three nights. Something came. Not a boat.'],
  'Fishing Village': ['Every house has the kettle on. Nobody is home.', 'Shoes by every door. Forty pairs.', 'Don\'t eat at the long table. It isn\'t laid for you.'],
  Circus: ['They were clapping when we came in. They stopped when we looked.', 'Free entry. Read the small print. There isn\'t any exit.', 'There\'s one empty seat. DO NOT SIT.'],
  'Old Hotel': ['Complaint: no towels, no staff, head in lobby asked for lunch.', 'Dave says it only wants a snack. Dave gave it ours.'],
  'Radio Tower': ['A voice answered. It asked how many of us there were.', 'Got through! They said Dave already cancelled the search.'],
  'Cargo Ship': ['Her horn takes a while to wake up. Long enough to run.', 'Dave pulled the horn and waited to hear it. So did somebody else.'],
  Observatory: ['Turn it and you see where he walks. He sees the light too.', 'Dave watched him all night. He was coming closer all night.'],
  Ruins: ['Old picture on the wall: a boat, six people, a big mouth. We are six.', 'The carvings are a menu. Dave laughed. We\'re on it.'],
  'Palm Grove': ['Dave says share the coconuts with the head. Dave is getting thin.', 'It lies less when you feed it. Coconuts work.'],
  Hospital: ['Visiting hours: they come to you.', 'Took the bandages. Left a tip. Something took the tip.', 'Dave says it promised him a boat. Him. Not us.'],
  'Beach Club': ['Bar tab: six drinks, five straws. Who isn\'t here?', 'Battery\'s gone again. Dave is helping us look.'],
  'Giant Totem': ['Someone keeps leaving it hats. This one is my hat.', 'DAVE WAS HERE. (Under it, other writing: STILL IS.)'],
  Shipwreck: ['Same company. Same boat. Same guide. He looked the same age.', 'This was our boat. Dave had the fuel. Has anyone seen Dave?'],
  Campground: ['The old tent hasn\'t opened in eleven days. It\'s breathing.', 'Dave talks to the head at night. It\'s the answering that bothers me.'],
  Temple: ['Dave prayed. Something said "and for the table?"', 'Bowls everywhere. All licked.'],
  Chapel: ['Six candles for six of us. Four are out.', 'We buried Dave\'s hat. It\'s all there was.'],
  Waterfall: ['Washed my face. The other face didn\'t.', 'Best view on the island. Can\'t hear him coming, though.'],
};
/** Scratched on the inside of places people hide in. */
const SCRATCHED = [
  'he checks this one second', 'COUNT TO FORTY. THEN AGAIN.', 'dave was here. dave snores.', 'there were two of us in here', 'he looked right at me. he waved.',
  'DONT SNEEZE', 'roomier than the hotel', 'he knows. he just likes to wait.', 'we took turns outside. i won.', 'night 3. i\'ve started to like the smell',
  'IIII IIII IIII II', 'it told him where i was. i\'d fed it twice.', 'HELP (someone has corrected the spelling)',
  'mum, i\'m fine. the weather is misty.', 'occupied', 'don\'t come out when it goes quiet', 'one star', 'he\'s sitting on the lid', 'i can hear the boat',
];

// --- The end ------------------------------------------------------------------------------------------------------------

/** What it takes to say something true about how somebody's match went. */
interface Tale {
  fed: number;
  fitted: string[];
  stole: string[];
  saved: number[];
  savedBy: number[];
  downs: number;
  caught: number;
  hits: number;
  bonks: number;
  hidden: number;
  carried: number;
  threw: number;
  ghostAt: number;
  downAt: { time: number; left: number; place: string; hiding: boolean; totem: boolean; part: string } | undefined;
  searched: number;
  /** Who carried them over a shoulder, or -1. */
  lift: number;
  left: boolean;
  /** Said no to the totem, and whom they could have got even with, or -1. */
  no: boolean;
  forgave: number;
}

export interface Ending {
  /** One line for each player, in seat order. */
  lines: string[];
  /** The totem always has the last word. */
  last: string;
}

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const count = (n: number) => NUMBERS[n] ?? String(n);
const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const steps = (metres: number) => Math.max(1, Math.round(metres / 0.8));
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${count(n)} times`);
const plenty = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? '' : 's'}`;

type Words = Record<string, string | number>;

/** Fills in {name}. {Name} starts with a capital and {NAME} shouts. */
function fill(line: string, words: Words): string {
  return line.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = words[key.toLowerCase()];
    const text = typeof value === 'number' ? count(value) : (value ?? '');
    return key === key.toUpperCase() && key.length > 1 ? text.toUpperCase() : key[0] === key[0].toUpperCase() ? big(text) : text;
  });
}

/** So many seconds after somebody told on a friend, what happens to that friend is their doing. */
const SOLD_FOR = 60;

interface Saying {
  /** A pool to choose from, or the very words when several people hear the same thing. */
  lines: readonly string[] | string;
  words: Words;
  /** Higher ones push lower ones out. 9 interrupts. */
  rank: number;
  from: number;
  until: number;
  by?: 'note';
  /** Settled when it is said: in a match that was saved meanwhile (save.ts) the pool is a copy. */
  about?: Sign;
  place?: string;
}

interface Before {
  status: Player['status'];
  hp: number;
  hiding: number;
  carry: number;
  food: number;
  limp: number;
  hold: number;
  bot: boolean;
  caught: boolean;
  role: Player['role'];
  deal: number;
  dealTime: number;
  snared: number;
  heldBy: number;
}

/** Seconds without a word before it says something it was not asked. */
const SILENCE = 5;
const ABOARD_NEAR = 9;
const IN_BOAT = -2;
const ON_GROUND = -1;
const isSnack = (kind: string) => kind === 'coconut' || kind === 'fish';

export class Story {
  private rng: () => number;
  private used = new Set<string>();
  private next = new Map<number, Saying>();
  private quiet: number[];
  private before: Before[];
  private holders: number[];
  private pockets: string[][];
  /** What was in the air a moment ago. */
  private flying = new Set<number>();
  private tales: Tale[];
  private belly = 55;
  private mood: Mood = 1;
  private began = false;
  private woke = false;
  private moon = false;
  private engine = false;
  private sailing = false;
  private done = false;
  private wokeAt = 0;
  private lastHolder = -1;
  private lostAt = -99;
  private wet = false;
  private carried = new Set<number>();
  private flung = false;
  private hintAt = 0;
  private turn = 0;
  /** Just picked up, and nothing useful said yet. */
  private lifted = false;
  private decoys = new Map<number, { real: Place; place: Place }>();
  private yellAt = 0;
  private showAt = 0;
  private lastHint = '';
  /** What tonight is, for whoever had something else to hear first. */
  private later: { to: number; line: string; at: number }[] = [];
  /** The last place it sent its holder for a part. */
  private sent: { to: number; place: string; item: number; lie: boolean } | undefined;
  private heldSince = new Map<number, number>();
  private seen = new Set<string>();
  /** Where it has told everyone a part is. It does not go back on that. */
  private told = new Map<number, { place: string; at: number; times: number }>();
  private fedAt = -99;
  /** Food buys one true answer about the nearest part. */
  private owed: { to: number; at: number } | undefined;
  private rose = new Set<number>();
  private readyAt = Infinity;
  private stolen = new Set<number>();
  private hush = 0;
  /** How often it truly told somebody where a part lies. */
  private said = new Map<string, number>();
  /** When it last told somebody anything about a part, true or not. */
  private toldAt = new Map<string, number>();
  /**
   * Lines from the last matches in this browser, kept for when nothing else is left. With `#` it stays out of a saved match
   * (save.ts): whoever loads one has a memory of their own, and an evening's worth of lines made it too big to hand over.
   */
  readonly #stale = memory();
  private temptAt = 75;
  /** Whom it will soon tell what it wants. */
  private owes = new Map<number, number>();
  private taughtCry = new Set<number>();
  private downSince: Record<number, number> = {};
  private haunt = new Map<number, number>();
  private pages: { x: number; z: number; text: string }[] | undefined;

  constructor(private game: Game, seed: number) {
    this.rng = makeRng(seed ^ 0x7e11a7e5);
    const { players, items } = game.world;
    this.quiet = players.map(() => 0);
    this.before = players.map(copy);
    this.holders = items.map((i) => i.holder);
    this.pockets = players.map(() => []);
    this.tales = players.map(() => ({
      fed: 0, fitted: [], stole: [], saved: [], savedBy: [], downs: 0, caught: 0, hits: 0, bonks: 0, hidden: 0, carried: 0, threw: 0,
      ghostAt: 0, downAt: undefined, searched: 0, lift: -1, left: false, no: false, forgave: -1,
    }));
    // A match guessed from what one guest saw (save.ts) is well under way. What everybody has seen is not told again.
    const w = game.world;
    this.began = w.phase !== 'reveal';
    this.woke = this.began && w.killerWait <= 0;
    this.moon = w.bloodMoon;
    this.engine = w.engine > 0;
    this.sailing = w.sailing > 0;
  }

  // --- Speaking -----------------------------------------------------------------------------------------------

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)];
  }

  /** How many matches ago this browser last heard it, whoever and whatever it was about. */
  private age(line: string): number {
    return Math.min(this.#stale.get(line) ?? 99, this.#stale.get(this.shape(line)) ?? 99);
  }

  /** A line without its names and numbers. */
  private shape(line: string): string {
    return shapeOf(line, [...this.game.world.players, ...PLACES].map((p) => p.name));
  }

  /** Any of these, but rather the one not heard for longest. */
  private vary(lines: readonly string[]): string {
    const age = (l: string) => this.age(l);
    const oldest = Math.max(...lines.map(age));
    return this.pick(lines.filter((l) => age(l) === oldest));
  }

  /** A line nobody has heard this match, or nothing. */
  private fresh(lines: readonly string[]): string | undefined {
    const left = lines.filter((l) => !this.used.has(l));
    if (!left.length) return undefined;
    const line = this.vary(left);
    this.used.add(line);
    return line;
  }

  /** Something to say to one person. It waits its turn, and is dropped if the moment passes. The screen leaves out most lines that point at nothing. */
  private say(to: number, lines: readonly string[] | string, rank: number, words: Words = {}, wait = 0, keep = 7, points: Pick<Saying, 'about' | 'place'> = {}): void {
    const now = this.game.world.time;
    const waiting = this.next.get(to);
    if (waiting && waiting.rank > rank && waiting.until > now) return;
    if (this.game.world.players[to].bot || (typeof lines !== 'string' && lines.every((l) => this.used.has(l)))) return;
    const about = [YELL, YELL_FRIEND, YELL_KILLER].includes(lines as string[]) ? 'yell' : BARGAIN.includes(lines as string[]) ? 'deal' : undefined;
    this.next.set(to, { lines, words, rank, from: now + wait, until: now + wait + keep, about, ...points });
  }

  private everyone(lines: readonly string[], rank: number, words: Words = {}, wait = 0, who = (_: Player) => true): void {
    const line = this.fresh(lines);
    if (!line) return;
    // Everybody hears the same words, so they are chosen now.
    for (const p of this.game.world.players) if (who(p)) this.say(p.id, fill(p.role === 'killer' ? FOR_HIM[line] ?? line : line, words), rank, {}, wait, 12);
  }

  private news(text: string): void {
    this.game.events.push({ type: 'news', text });
  }

  private utter(): void {
    const { time } = this.game.world;
    for (const [to, s] of this.next) {
      // Small talk leaves a silence after the last line. News does not wait for one.
      if (time < s.from || (time < this.quiet[to] + (s.rank < 5 ? SILENCE : 0) && s.rank < 9) || time < this.quiet[to] - 3 || (time < this.hush && s.rank < 7)) continue;
      this.next.delete(to);
      if (time > s.until) continue;
      const line = typeof s.lines === 'string' ? s.lines : this.fresh(s.lines);
      if (!line) continue;
      this.send(to, fill(line, s.words), s.by ? { by: s.by } : s.about ? { about: s.about, ...(s.place ? { place: s.place } : {}) } : {});
    }
  }

  private send(to: number, text: string, more: { by?: 'note'; about?: Sign; place?: string; aside?: boolean } = {}): void {
    this.quiet[to] = this.game.world.time + 3.2 + text.length * 0.055;
    this.game.events.push({ type: 'tip', to, text, ...(more.by ? undefined : { mood: this.mood }), ...more });
  }

  // --- Watching ------------------------------------------------------------------------------------------------

  /** Once per tick, after the rules have run. */
  step(dt: number): void {
    const w = this.game.world;
    if (this.done) return;
    if (w.phase === 'over') {
      this.done = true;
      this.game.events.push({ type: 'end', ...this.ending(), acts: this.game.weight.acts });
      remember(this.used);
      return;
    }
    if (w.phase !== 'play') return;
    if (!this.began) this.begin();
    if (!this.woke && w.killerWait <= 0) {
      this.woke = true;
      this.news(`The ${big(w.killerLook)} is awake`);
    }
    for (const { to, line } of this.later.filter((l) => w.time >= l.at)) this.say(to, line, 7, {}, 0, 14);
    this.later = this.later.filter((l) => w.time < l.at);
    this.watchItems(w);
    this.watchPeople(w, dt);
    this.watchTotem(w, dt);
    this.watchBoat(w);
    this.watchBalloon(w);
    this.readNotes(w);
    this.dun(w);
    this.tempt(w);
    this.whisper(w);
    this.utter();
    this.before = w.players.map(copy);
    this.flying = new Set(w.items.filter((i) => i.hot > 0).map((i) => i.id));
  }

  private begin(): void {
    this.began = true;
    const w = this.game.world;
    const friends = w.players.filter((p) => p.role !== 'killer').length - 1;
    // Everybody reads the same. The killer sees a clock until he wakes, and whoever has a bargain hears of that first.
    const tonight = this.fresh(TONIGHT[nightOf(w)] ?? []);
    for (const p of w.players) {
      if (p.role === 'killer') this.say(p.id, WAKE[w.killerLook], 6, {}, 1, 14);
      else if (w.duel) this.clue(p);
      // A private bargain must arrive before the night announcement replaces it.
      else this.say(p.id, p.role === 'traitor' ? DEAL : tonight ?? OPENING, 6, { n: friends }, w.out && !(tonight && p.role === 'traitor') ? 10 : 1.2, 14);
      if (tonight && p.role !== 'survivor') this.later.push({ to: p.id, line: p.role === 'killer' ? FOR_HIM[tonight] ?? tonight : tonight, at: w.time + (p.role === 'killer' ? w.killerWait + 1 : 10) });
    }
  }

  /** Theirs alone. If they cannot solve it, `mercy` gives the name later. */
  private clue(p: Player): void {
    const [part] = this.game.parts;
    const { name } = placeOf(part);
    this.told.set(part.id, { place: name, at: this.game.world.time, times: 0 });
    // A computer player solves every other riddle.
    if (!p.bot) this.say(p.id, fill(CLUE, { part: part.kind, riddle: RIDDLE[name] ?? name }), 9, {}, 1.6, 14, { about: part.kind as Sign });
    else if (this.rng() < 0.5) this.game.events.push({ type: 'tip', to: p.id, text: part.kind, place: name });
  }

  private watchItems(w: World): void {
    for (const item of w.items) {
      const was = this.holders[item.id];
      if (was === item.holder) continue;
      this.holders[item.id] = item.holder;
      const by = w.players[was];
      if (item.holder >= 0) this.heldSince.set(item.id, w.time);
      if (isPart(item)) {
        if (item.holder === IN_BOAT) for (const key of [...this.said.keys()]) if (key.split(',')[1] === String(item.id)) this.said.delete(key);
        if (item.holder === IN_BOAT && by) {
          this.tales[by.id].fitted.push(item.kind);
          const left = w.items.filter((i) => isPart(i) && i.holder !== IN_BOAT).length;
          this.news(left ? `${big(item.kind)} fitted. ${big(count(left))} to go` : 'The boat is ready. Start it');
          if (left) {
            this.toHolder(w.players[this.game.totem.holder]?.role === 'killer' ? FITTED_KILLER : FITTED, 4, {}, 1.5, by.id);
            const mine = this.tales[by.id];
            const risen = FIXER_RISEN.some((l) => !this.used.has(l));
            const first = w.items.filter((i) => isPart(i) && i.holder === IN_BOAT).length === 1;
            this.say(by.id, by.role === 'traitor' ? TRAITOR_FIX : this.stolen.has(item.id) ? REFIT : mine.ghostAt && risen ? FIXER_RISEN : first && !this.stolen.size ? FIXER_FIRST : mine.fitted.length > 1 ? FIXER_MORE : FIXER, 5, { part: item.kind }, 1);
          } else {
            this.readyAt = w.time;
            this.everyone(READY, 7, {}, 1.5, (p) => p.role === 'survivor' && p.status !== 'ghost');
            const helper = w.players.find((p) => p.role === 'traitor' && p.status === 'up');
            if (helper) this.say(helper.id, helper.caught ? READY : READY_TRAITOR, 7, {}, 1.5);
            if (this.game.killer) this.say(this.game.killer.id, READY_KILLER[w.killerLook], 7, {}, 1.5);
          }
        } else if (was === IN_BOAT) {
          this.stolen.add(item.id);
          this.told.delete(item.id);
          this.news(`Somebody took the ${item.kind} out of the boat`);
          const thief = w.players.find((p) => p.role === 'traitor');
          if (thief) {
            this.tales[thief.id].stole.push(item.kind);
            this.say(thief.id, STOLE, 7, {}, 0.8);
          }
          this.toHolder(w.players[this.game.totem.holder]?.role === 'killer' ? TAKEN_KILLER : TAKEN, 5, {}, 1.5, thief?.id);
        }
      }
      if (item.kind === 'totem') this.changeHands(w, was, item.holder);
      if (isSnack(item.kind) && was === ON_GROUND && item.holder < IN_BOAT) {
        const eater = w.players.find((p) => p.food > this.before[p.id].food);
        if (eater) this.pockets[eater.id].push(item.kind);
      }
    }
  }

  private toHolder(lines: readonly string[], rank: number, words: Words = {}, wait = 0, except = -1): void {
    const holder = this.game.totem.holder;
    if (holder >= 0 && holder !== except) this.say(holder, lines, rank, words, wait);
  }

  private changeHands(w: World, was: number, now: number): void {
    if (was >= 0) {
      this.lastHolder = was;
      this.lostAt = w.time;
    }
    if (was >= 0 && this.game.totem.hot > 1) {
      this.flung = true;
      this.tales[was].threw++;
    }
    const p = w.players[now];
    if (!p) return;
    const last = w.players[this.lastHolder];
    const name = last?.name ?? '';
    const pool = p.role === 'killer' ? PICKUP.killer
      : this.wet ? PICKUP.sea
        : this.flung && last === p ? PICKUP.thrown
          : !last ? PICKUP.first
            : last === p ? PICKUP.again
              : last.status === 'up' ? PICKUP.shared : PICKUP.widow;
    this.wet = this.flung = false;
    // What it was about to say to someone walking past.
    if ((this.next.get(p.id)?.rank ?? 9) <= 3) this.next.delete(p.id);
    // It fell out of the same hands for a moment: nothing to say.
    if (last === p && w.time - this.lostAt < 6) return;
    this.say(p.id, pool, 5, { name }, 0.5);
    this.hintAt = w.time + 6;
    // Whoever gives up both hands for it hears about a part first.
    this.turn = 0;
    this.lifted = true;
  }

  private watchPeople(w: World, dt: number): void {
    const killer = this.game.killer;
    const rose: string[] = [];
    for (const p of w.players) {
      const old = this.before[p.id];
      const tale = this.tales[p.id];
      if (p.bot && !old.bot) {
        tale.left = true;
        this.news(`${p.name} went home. Something is wearing ${p.name}`);
      }
      if (p.hp < old.hp && p.role !== 'killer') tale.hits++;
      if (p.hiding >= 0) tale.hidden += dt;
      if (!this.carried.has(p.id) && carriedBy(p).pull > 0.5) {
        this.carried.add(p.id);
        this.say(p.id, CARRIED, 9, {}, 0, 4);
      }
      if (p.hiding >= 0 && old.hiding < 0) this.scratch(p);
      if (old.status === 'up' && p.status === 'down') {
        const boat = dist(p, BOAT);
        const held = w.items[old.carry]?.kind ?? '';
        tale.downs++;
        this.downSince[p.id] = w.time;
        const part = old.carry >= 0 && isPart(w.items[old.carry]);
        tale.downAt = { time: w.time, left: boat, place: nearestPlace(p).name, hiding: old.hiding >= 0, totem: held === 'totem', part: part ? held : '' };
        this.news(`${p.name} is down`);
        const told = this.game.weight.acts.findLast((a) => a.what === 'told' && a.to === p.id && w.time - a.at < SOLD_FOR);
        const seller = told && w.players[told.by];
        if (seller?.role === 'traitor' && seller.status === 'up') this.say(seller.id, SOLD_DOWN, 8, { name: p.name }, 1.2, 10, { about: 'deal' });
        this.say(p.id, p.role === 'traitor' ? DEAL_DOWN : this.rng() < 0.4 && NEARLY[w.killerLook].some((l) => !this.used.has(l)) ? NEARLY[w.killerLook] : DOWN_SELF, 7, {}, 1.5);
        // A traitor who was found out goes down by the hands of friends, and whoever confesses by the totem's.
        const his = !!killer && dist(killer, p) < 7;
        if (his && w.players[this.game.totem.holder]?.role !== 'killer') this.toHolder(DOWN_HEARD, 5, { name: p.name }, 1, p.id);
        if (his) {
          this.tales[killer.id].caught++;
          const nth = TALLY[w.killerLook][this.tales[killer.id].caught - 1];
          this.say(killer.id, nth ? [nth] : CAUGHT[w.killerLook], 5, {}, 1.2);
        }
      }
      if (old.status === 'down' && p.status === 'up') {
        const friend = w.players.filter((q) => q !== p && this.before[q.id].hold > 1 && q.hold <= 0 && dist(p, q) < 4).sort((a, b) => dist(a, p) - dist(b, p))[0];
        if (friend) {
          tale.savedBy.push(friend.id);
          this.tales[friend.id].saved.push(p.id);
          this.say(friend.id, UP_FRIEND, 4, { name: p.name }, 1);
          // Never small talk that the screen leaves out while the killer is close: that is when it happens.
          if (p.role === 'traitor') this.say(p.id, DEAL_SAVED, 8, { name: friend.name }, 1, 7, { about: 'deal' });
          else this.say(p.id, UP_SELF, 6, { name: friend.name }, 1);
        }
      }
      if (p.deal !== old.deal || p.role !== old.role) this.bargain(p, old);
      if (p.caught && !old.caught) {
        this.news('A traitor was caught');
        this.say(p.id, CAUGHT_OUT, 8, {}, 1);
        this.toHolder(killer && this.game.totem.holder === killer.id ? ['One of them is on your side. Badly.'] : CAUGHT_HEARD, 5, {}, 1.5, p.id);
      }
      const hands = w.players[Math.max(p.heldBy, old.heldBy)];
      if (hands && hands.role !== 'killer' && p.status === 'down' && p.heldBy >= 0 && old.heldBy < 0) {
        tale.lift = hands.id;
        this.say(p.id, LIFTED, 6, { name: hands.name }, 0.5);
      }
      if (hands && hands.role !== 'killer' && p.status === 'up' && p.heldBy < 0 && p.stun > 0.2) this.say(p.id, TOSSED, 5, { name: hands.name }, 0.6, 4);
      if (p.snared > 0 && old.snared <= 0) {
        this.say(p.id, SNARED, 6, {}, 0.3, 3);
        if (killer) this.say(killer.id, SNARER, 5, {}, 0.5);
      }
      if (p.status === 'up' && old.status === 'ghost') {
        rose.push(p.name);
        this.rose.add(p.id);
        // The moon gives two hearts back, a good fright only one.
        this.say(p.id, p.hp < 2 ? RISEN_BOO : RISEN, 9, {}, 1.5);
      }
      if (p.status === 'ghost' && old.status !== 'ghost') {
        const again = tale.ghostAt > 0;
        tale.ghostAt = w.time;
        this.news(`${p.name} is a ghost`);
        const gone = w.players.filter((q) => q.status === 'ghost').length;
        // The first one is followed by silence.
        if (!this.hush) this.hush = w.time + 18;
        this.everyone(again ? SECONDS : gone > 1 ? FRESH : COUNT, 8, { name: p.name, n: w.players.length - 1 }, 2, (q) => q !== p);
        this.say(p.id, p.role === 'traitor' ? DEAL_GHOST : GHOST_SELF, 7, {}, 2);
        if (again) this.seen.add(`boo${p.id}`);
        this.haunt.set(p.id, w.time + (again ? 20 : 8));
      }
      if (p.status === 'ghost' && old.status === 'ghost' && p.hp > old.hp) {
        this.say(p.id, BOOED, 6, {}, 0.8, 4);
        if (killer) this.say(killer.id, BOOED_KILLER, 5, {}, 0.8, 4);
      }
      if (p.status === 'ghost' && w.time > (this.haunt.get(p.id) ?? Infinity)) {
        this.haunt.set(p.id, w.time + 45);
        const how = !this.seen.has(`boo${p.id}`) && w.sailing <= 0;
        this.seen.add(`boo${p.id}`);
        // The very words, not a pool: each of the dead has to hear it.
        // After the joke, while the island is still quiet for everybody else.
        if (how) this.say(p.id, fill(HAUNT_HOW[0], { n: scaresFor(w.players.length) }), 7);
        else this.say(p.id, AFTER[w.killerLook].some((l) => !this.used.has(l)) && this.rng() < 0.6 ? AFTER[w.killerLook] : GHOST_LATER, 1);
      }
    }
    if (rose.length) this.news(rose.length === 1 ? `${rose[0]} is back` : 'The dead are back');
    if (killer && killer.limp > 0.5 && this.before[killer.id].limp <= 0) {
      // Only what has just hit him, not what lay there when he fell over something else. The words are all about a coconut.
      const thrown = w.items.find((i) => i.kind === 'coconut' && this.flying.has(i.id) && i.hot <= 0 && i.thrower >= 0 && i.thrower !== killer.id && i.holder === ON_GROUND && dist(i, killer) < 1.8);
      if (thrown) {
        this.tales[thrown.thrower].bonks++;
        if (this.tales[thrown.thrower].bonks < 3) this.say(thrown.thrower, BONKED, 6, {}, 0.8, 4);
      }
    }
    for (const e of this.game.events) {
      if (e.type === 'ping' && e.why === 'reveal' && killer && w.time > this.showAt) {
        this.showAt = w.time + 85;
        this.say(killer.id, this.rng() < 0.6 && REVEAL_BY[w.killerLook].some((l) => !this.used.has(l)) ? REVEAL_BY[w.killerLook] : REVEAL, 6);
      }
      if (e.type === 'sound' && e.name === 'hide' && killer && e.x === killer.x && e.z === killer.z) this.tales[killer.id].searched++;
      if (e.type !== 'sound') continue;
      const name: string = e.name;
      const here = w.players.filter((q) => q !== killer && q.status !== 'ghost' && dist(q, e) < 2.5).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (name === 'bite') {
        this.toHolder(BIT, 10, {}, 0.6);
        if (killer) this.say(killer.id, BITTEN, 8, {}, 0.6);
      }
      if (name === 'fit' && here && here.hiding >= 0 && !this.seen.has(`fit${here.id}`)) {
        this.seen.add(`fit${here.id}`);
        // It explains why he comes, so nothing goes before it.
        this.say(here.id, COUGHED, 12, {}, 0.3, 8, { about: 'hunter' });
      }
      // Neither rust nor blows help with a riddle.
      const work = w.items.some((i) => isKnot(i) && dist(i, e) < 1) ? undefined : name === 'clang' ? CLANG : name === 'pull' ? PULL : undefined;
      if (work && here && !this.seen.has(`${name}${here.id}`)) {
        this.seen.add(`${name}${here.id}`);
        this.say(here.id, work, 5, {}, 0.4, 4);
      }
      if (name === 'honk' && here) {
        this.say(here.id, HONKED, 6, {}, 0.6, 4);
        if (killer) this.say(killer.id, HONKER, 5, {}, 0.8);
      }
    }
  }

  // --- The totem -------------------------------------------------------------------------------------------------

  private watchTotem(w: World, dt: number): void {
    const totem = this.game.totem;
    const holder = w.players[totem.holder];
    if (totem.lost > 0) this.wet = true;
    const old = this.mood;
    const fed = w.belly > this.belly + 5;
    const feeder = fed ? w.players.find((p) => p.food < this.before[p.id].food) : undefined;
    this.belly = w.belly;
    this.mood = moodOf(w.belly);
    if (feeder) this.fedAt = w.time;
    // What was thrown is not in the pocket any more.
    for (const p of w.players) if (p !== feeder) this.pockets[p.id].splice(0, Math.max(0, this.before[p.id].food - p.food));
    if (feeder && feeder.role !== 'killer') this.owed = { to: feeder.id, at: w.time + 6 };
    if (feeder) this.thank(feeder, old);
    else if (this.mood > old && holder) this.say(holder.id, (holder.role === 'killer' ? TURNING_KILLER : TURNING)[this.mood], 4);
    if (w.bloodMoon && !this.moon) {
      this.moon = true;
      this.news('Blood moon');
      this.everyone(this.rng() < 0.85 ? MOON_BY[w.killerLook] : this.mood === 0 ? MOON_FULL : MOON, 9, { n: Math.round(w.time / 60) }, 2.5, (p) => p.role !== 'killer' && !(this.before[p.id].status === 'ghost' && p.status === 'up'));
      if (this.game.killer) this.say(this.game.killer.id, MOON_KILLER, 9, {}, 2.5);
    }
    const guest = this.owed && w.players[this.owed.to];
    if (this.owed && guest && w.time >= this.owed.at && !this.next.has(guest.id) && w.time >= Math.max(this.hush, this.quiet[guest.id] + 1)) {
      this.owed = undefined;
      if (guest.status === 'up') this.hint(w, guest, true);
      if (guest === holder) this.hintAt = w.time + 19;
    }
    if (!holder) {
      if (totem.holder === ON_GROUND && totem.lost <= 0) this.callOut(w);
      return;
    }
    this.tales[holder.id].carried += dt;
    this.enter(holder);
    if (this.mood === 3) this.yell(w, holder);
    if (w.time < this.hintAt || w.time < Math.max(this.hush, this.quiet[holder.id] + SILENCE) || this.next.has(holder.id)) return;
    this.hintAt = w.time + 19 + this.mood * 2 + (holder.role === 'killer' ? 12 : 0);
    this.speak(w, holder);
  }

  /** Three hints, then something about you, itself or its man. */
  private speak(w: World, holder: Player): void {
    if (this.turn++ % 4 === 2) {
      const memory = holder.role !== 'killer' && this.rng() < 0.65 && this.recall(w, holder);
      if (memory) return this.send(holder.id, memory);
      const near = w.players.find((q) => q !== holder && q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && dist(q, holder) < 9);
      const killers = holder.role !== 'killer' && this.rng() < 0.45;
      const mine = holder.role === 'killer' ? this.fresh(KILLER_TALK[w.killerLook]) : undefined;
      if (mine) return this.send(holder.id, mine);
      const pool = w.bloodMoon && MOON_TALK.some((l) => !this.used.has(l)) ? MOON_TALK
        : near && this.rng() < 0.4 ? FRIEND_NEAR : killers ? ABOUT_KILLER[w.killerLook] : TALK[this.mood];
      // The rest is for guests. He gets a hint when it has nothing left to say to him.
      const line = holder.role === 'killer' ? undefined : this.fresh(pool) ?? this.fresh(TALK[this.mood]);
      if (line) return this.send(holder.id, fill(line, { name: near?.name ?? '' }));
    }
    this.hint(w, holder);
  }

  /** Something it noticed earlier. Only what the holder did or could have heard about. */
  private recall(w: World, holder: Player): string | undefined {
    const t = this.tales[holder.id];
    const name = (id: number | undefined) => (id === undefined ? '' : w.players[id].name);
    const others = w.players.filter((q) => q !== holder && q.role !== 'killer');
    const down = others.find((q) => q.status === 'down' && w.time - this.downSince[q.id] > 8);
    const eaten = others.filter((q) => q.status === 'ghost');
    const saved = t.saved.findLast((id) => w.players[id].status === 'up');
    const list: [readonly string[], unknown, Words][] = [
      [RECALL.left, down, { name: down?.name ?? '' }],
      [RECALL.savedBy, t.savedBy.length, { name: name(t.savedBy.at(-1)) }],
      [RECALL.saved, saved !== undefined, { name: name(saved) }],
      [RECALL.bonked, t.bonks, {}],
      [RECALL.threw, t.threw, {}],
      [RECALL.fitted, t.fitted.length, { part: t.fitted.at(-1) ?? '' }],
      [RECALL.eaten, eaten.length, { name: eaten.length ? this.pick(eaten).name : '' }],
      [RECALL.hid, t.hidden > 25, {}],
      [RECALL.downed, t.downAt, { place: t.downAt?.place ?? '' }],
      [RECALL.starved, t.carried > 60 && !t.fed && this.mood > 1, {}],
    ];
    const open = list.filter(([pool, ok]) => ok && !this.seen.has(`${holder.id}${pool[0]}`) && pool.some((l) => !this.used.has(l)));
    if (!open.length) return undefined;
    const [pool, , words] = this.pick(open);
    this.seen.add(`${holder.id}${pool[0]}`);
    return fill(this.fresh(pool)!, words);
  }

  /** The rules ask for a scream: it gives the holder away. Not every one needs words. */
  private yell(w: World, holder: Player): void {
    if (!this.game.events.some((e) => e.type === 'ping' && e.why === 'yell') || w.time < this.yellAt) return;
    this.yellAt = w.time + 50;
    if (holder.role === 'killer') return this.say(holder.id, YELL_KILLER, 9);
    const friends = w.players.filter((q) => q !== holder && q.role !== 'killer' && q.status === 'up');
    const named = friends.length > 0 && this.rng() < 0.4 && YELL_FRIEND.some((l) => !this.used.has(l));
    this.say(holder.id, named ? YELL_FRIEND : YELL, 9, { name: named ? this.pick(friends).name : '' });
  }

  private thank(p: Player, was: Mood): void {
    const n = ++this.tales[p.id].fed;
    const snack = this.pockets[p.id].shift();
    const special = snack === 'fish' ? FED_FISH : FED_COCONUT;
    const pool = p.role === 'killer' ? FED_KILLER
      : p.hp > this.before[p.id].hp && FED_HURT.some((l) => !this.used.has(l)) ? FED_HURT
      : n >= 3 && this.rng() < 0.6 ? (this.rng() < 0.5 && this.tales.every((t, i) => i === p.id || !t.fed) ? FED_ALONE : FED_OFTEN)
        : was < 3 && this.rng() < 0.4 ? special : FED[was];
    this.say(p.id, p.role === 'killer' || pool.some((l) => !this.used.has(l)) ? pool : FED[was], 8, { n }, 0.4, 7, { about: 'totem' });
    // Full again: what it says next is worth more.
    if (this.mood === 0 && was > 0) this.hintAt = Math.min(this.hintAt, this.game.world.time + 6);
  }

  private callOut(w: World): void {
    const totem = this.game.totem;
    for (const p of w.players) {
      if (p.role === 'killer' || p.status !== 'up' || p.hiding >= 0 || p.carry >= 0 || dist(p, totem) > 7) continue;
      const key = `call${p.id}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      this.say(p.id, p.food > 0 ? CALL_FOOD : CALL, 3, {}, 0, 7, { about: 'totem' });
    }
  }

  private enter(holder: Player): void {
    const place = nearestPlace(holder);
    if (dist(holder, place) > Math.max(9, place.flat)) return;
    if (this.sent?.to === holder.id && this.sent.place === place.name) {
      const { lie, item } = this.sent;
      this.sent = undefined;
      const part = this.game.world.items[item];
      const there = part.holder === ON_GROUND && nearestPlace(part).name === place.name;
      // Somebody may have carried it off since, or brought it here.
      if (lie !== there) this.say(holder.id, lie ? BROKE_WORD : KEPT_WORD, 5, { place: place.name, part: this.game.world.items[item].kind }, lie ? 3 : 0.5, 7, { about: 'totem' });
    }
    if (this.seen.has(place.name)) return;
    this.seen.add(place.name);
    if (holder.role !== 'killer') this.say(holder.id, PLACE_TALK[place.name] ?? [], 2, {}, 1, 9);
  }

  // --- Hints ---------------------------------------------------------------------------------------------------------

  /** Something useful to the holder. The hungrier it is, the likelier it is wrong. */
  private hint(w: World, holder: Player, owed = false): void {
    const { game } = this;
    // A good meal buys the truth for a while.
    const lie = this.rng() < game.lieChance && !owed && !(this.mood === 0 && w.time - this.fedAt < 45);
    const somewhere = (real: Place, sure = false) => (lie && !sure ? this.pick(PLACES.filter((p) => p !== real && p !== nearestPlace(holder))) : real).name;
    const options: { key: string; pool: readonly string[]; words: Words; about?: Sign; rough?: string; item?: number; known?: boolean; false?: boolean; spare?: string[][] }[] = [];
    const others = w.players.filter((p) => p !== holder && p.role !== 'killer');
    const killer = game.killer;
    if (holder.role === 'killer') {
      const prey = others.filter((p) => p.status === 'up');
      if (prey.length) options.push({ key: 'prey', about: 'eye', pool: PREY[this.mood], words: { place: somewhere(nearestPlace(this.pick(prey))) }, false: lie, spare: this.others(PREY) });
    } else {
      const loose = w.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0
        // Not one a friend is about to pick up: the tip would be old before anyone could use it.
        && !others.some((q) => q.status === 'up' && dist(q, i) < 15)).sort((a, b) => dist(a, holder) - dist(b, holder));
      for (const part of loose) {
        const told = this.told.get(part.id);
        const known = told?.place === placeOf(part).name;
        if (known && told && w.time - told.at < 60) continue;
        // Two places for one part within a minute sounds like a fault, not like a lie.
        if (!owed && w.time - (this.toldAt.get(`${holder.id},${part.id}`) ?? -99) < 60) continue;
        const times = this.said.get(`${holder.id},${part.id},${placeOf(part).name}`) ?? 0;
        if (times > 1) {
          if (times === 2) options.push({ key: 'known', about: part.kind as Sign, pool: KNOWN, words: {}, item: part.id });
          continue;
        }
        options.push({ key: part.kind, about: part.kind as Sign, pool: PART_HINT[this.mood], words: { part: part.kind, place: lie && !known ? this.decoy(part.id, placeOf(part), holder).name : placeOf(part).name }, rough: '{Part}. {Place}.', spare: this.others(PART_HINT), item: part.id, known, false: lie && !known });
      }
      const pocketed = w.items.find((i) => isPart(i) && w.players[i.holder] && i.holder !== holder.id && w.time - (this.heldSince.get(i.id) ?? 0) > 30
        // Only somebody who is truly walking the wrong way.
        && dist(w.players[i.holder], BOAT) > 40 && (BOAT.x - w.players[i.holder].x) * w.players[i.holder].vx + (BOAT.z - w.players[i.holder].z) * w.players[i.holder].vz < 0);
      if (pocketed) {
        const real = w.players[pocketed.holder];
        const wrong = others.filter((p) => p !== real && p.status === 'up');
        const name = lie && wrong.length ? this.pick(wrong).name : real.name;
        options.push({ key: 'pocket', about: pocketed.kind as Sign, pool: POCKET, words: { part: pocketed.kind, name }, false: true });
      }
      if (killer && w.killerWait <= 0) {
        const near = dist(killer, holder) < 16;
        // Nor may they prove that he is here with somebody else's face, or out of sight.
        const tricks = (killer.guise ?? HIMSELF) !== HIMSELF;
        const behind = holder.lantern ? BEHIND : BEHIND.filter((l) => !l.includes('lantern'));
        if (near) options.push({ key: 'close', pool: lie && !w.sailing ? ALL_CLEAR : behind, words: {}, false: tricks || (lie && !w.sailing) });
        else if (lie && this.rng() < 0.2) options.push({ key: 'close', pool: behind, words: {}, false: true });
      }
      // Once somebody has given it back, none of these lines is quite true.
      if (w.players.length >= 5 && holder.role !== 'traitor' && !w.players.some((p) => p.caught) && !this.game.weight.acts.some((a) => a.what === 'confessed') && (!this.seen.has(`deal${holder.id}`) || (this.stolen.size && this.rng() < 0.3))) {
        const traitor = w.players.find((p) => p.role === 'traitor');
        if (!this.stolen.size) options.push({ key: 'deal', about: 'snake', pool: (traitor !== undefined) !== lie ? DEAL_HINT.yes : DEAL_HINT.no, words: {} });
        const honest = others.filter((p) => p !== traitor);
        const name = lie && traitor ? traitor.name : honest.length ? this.pick(honest).name : '';
        if (name) options.push({ key: 'cleared', about: 'snake', pool: CLEARED, words: { name } });
      }
    }
    const paid = (owed || this.lifted) && options.find((o) => o.item !== undefined && o.key !== 'known');
    this.lifted = false;
    if (paid) options.splice(0, options.length, paid);
    // Danger first. After that, not the same thing twice running.
    const urgent = options.find((o) => o.key === 'close' && this.lastHint !== 'close');
    const choice = urgent ?? (options.length > 1 ? this.pick(options.filter((o) => o.key !== this.lastHint)) : options[0]);
    if (!choice) return;
    this.lastHint = choice.key;
    const line = this.fresh(choice.pool) ?? choice.spare?.map((l) => this.fresh(l)).find(Boolean) ?? (choice.rough && this.fresh([fill(choice.rough, choice.words)]));
    if (!line) return;
    const place = choice.words.place as string | undefined;
    // It cannot look you in the eye when it lies. About a friend it never can, true or not: its eyes must not prove a name.
    this.send(holder.id, fill(line, choice.words), { about: choice.about, place, ...(choice.false || choice.about === 'snake' ? { aside: true } : {}) });
    if (choice.key === 'deal' || choice.key === 'cleared') this.seen.add(`deal${holder.id}`);
    if (choice.item !== undefined) {
      const real = placeOf(w.items[choice.item]).name;
      const key = `${holder.id},${choice.item},${real}`;
      if (!place || place === real) this.said.set(key, (this.said.get(key) ?? 0) + 1);
    }
    if (choice.item !== undefined) this.toldAt.set(`${holder.id},${choice.item}`, w.time);
    if (choice.item !== undefined && place) this.sent = { to: holder.id, place, item: choice.item, lie: lie && !choice.known };
  }

  /** What it would say in its other moods, nearest first, for when this one has run dry. */
  private others(pools: Record<Mood, string[]>): string[][] {
    return ([0, 1, 2, 3] as Mood[]).filter((m) => m !== this.mood).sort((a, b) => Math.abs(a - this.mood) - Math.abs(b - this.mood) || a - b).map((m) => pools[m]);
  }

  /** The rules noticed that everyone is stuck. Always true: half a hint first, the place itself if they still cannot find it. */
  mercy(part: { id: number; kind: string; x: number; z: number }): void {
    const w = this.game.world;
    const place = placeOf(part).name;
    const before = this.told.get(part.id);
    const again = before?.place === place;
    const times = again ? before!.times + 1 : 0;
    const line = times > 1 ? '' : this.fresh(this.stolen.has(part.id) ? FREE_AGAIN : again ? FREE : HALF) ?? (again || this.stolen.has(part.id) ? '{Part}. {Place}.' : '{Part}. {Riddle}');
    this.told.set(part.id, { place, at: w.time, times });
    for (const p of w.players) {
      if (p.role === 'killer' || (p.status !== 'up' && p.status !== 'down')) continue;
      // Whoever has the name does not need the riddle.
      if (!again && this.said.get(`${p.id},${part.id},${place}`)) continue;
      // A computer player solves every other riddle, like those for one alone (`nudge`).
      if (p.bot) this.game.events.push({ type: 'tip', to: p.id, text: part.kind, ...(again || w.duel || this.rng() < 0.5 ? { place } : {}) });
      // A riddle, the name, and then it has said enough until the part moves.
      else if (times < 2) this.say(p.id, fill(line, { part: part.kind, place, riddle: RIDDLE[place] ?? place }), 8, {}, 0, 12, { about: part.kind as Sign, ...(/\{place\}/i.test(line) ? { place } : {}) });
    }
  }

  // --- The boat ---------------------------------------------------------------------------------------------------------

  /** The night with the balloon: when the radio wakes, and how long is left once it has flown. */
  private watchBalloon(w: World): void {
    const { out } = w;
    if (!out) return;
    const once = (what: string) => !this.seen.has(what) && !!this.seen.add(what);
    // After "one to go".
    if (out.on && (this.wokeAt ||= w.time) && w.time > this.wokeAt + 4 && !out.comes && once('radio')) for (const p of w.players) if (p.role !== 'killer' && p.status !== 'escaped') this.say(p.id, choice(w.players.length), 8, {}, 0, 14);
    if (out.left && once('gone')) this.news('The balloon is gone');
  }

  private watchBoat(w: World): void {
    if (w.engine > 0 && !this.engine) {
      this.engine = true;
      this.toHolder(w.players[this.game.totem.holder]?.role === 'killer' ? (w.killerLook === 'hermit' ? ENGINE_HERMIT : ENGINE_KILLER) : ENGINE, 6, {}, 0.6);
    }
    if (w.sailing > 0) {
      for (const p of w.players) {
        if (p.role === 'killer' || p.status !== 'up' || dist(p, BOAT) > ABOARD_NEAR || this.seen.has(`seat${p.id}`)) continue;
        this.seen.add(`seat${p.id}`);
        this.say(p.id, SEATED, 5, {}, 1);
      }
      if (this.sailing && w.sailing < 10 && w.sailing > 5 && !this.seen.has('ten')) {
        this.seen.add('ten');
        this.everyone(TEN, 8, {}, 0, (p) => p.role !== 'killer' && p.status === 'up');
      }
    }
    if (w.sailing > 0 && !this.sailing) {
      this.sailing = true;
      this.news(w.sailing > 6 ? `The boat leaves in ${Math.round(w.sailing)} seconds. Old Dock!` : 'The boat is leaving');
      const holder = w.players[this.game.totem.holder];
      const aboard = holder && holder.role !== 'killer' && dist(holder, BOAT) < 14 ? holder : undefined;
      if (aboard) this.say(aboard.id, ABOARD, 9, {}, 1.5);
      this.everyone(aboard ? SAILING_WITH : SAILING, 8, {}, 0.3, (p) => p !== aboard && p.role !== 'killer' && p.status === 'up');
      this.everyone(FAREWELL_GHOST, 8, {}, 0.3, (p) => p.status === 'ghost');
    }
  }

  // --- The traitor --------------------------------------------------------------------------------------------------------

  /** Only the one it bargains with ever hears these. */
  private bargain(p: Player, old: Before): void {
    if (this.game.world.phase !== 'play') return;
    const [foe, grudge] = [this.game.world.players[foeOf(p.deal)], this.game.weight.grudges.get(p.id)];
    if (foe && grudge) return this.say(p.id, GRUDGE[grudge.what], 9, { name: foe.name }, 0, 6);
    // It says its piece only once, whatever becomes of whom it was about.
    if (isAsked(p.deal) && isAsked(old.deal)) return;
    if (isAsked(p.deal)) return this.say(p.id, p.deal === Deal.left ? OFFER.left : p.hp < 3 ? OFFER.hurt : OFFER.alone, 9, {}, 0, 3);
    const n = neededIn(this.game.world.players.length) ?? 0;
    if (p.role === 'traitor' && old.role !== 'traitor') this.say(p.id, p.deal === Deal.paid ? (n ? STOPPED_N : STOPPED) : SIGNED, 9, { n }, 0.2);
    else if (p.role !== 'traitor' && old.role === 'traitor') this.say(p.id, CONFESSED, 9, {}, 0.6);
    else if (isAsked(old.deal) && p.mark > 0 && p.hp >= old.hp && old.dealTime > 0.05) {
      const t = this.tales[p.id];
      t.no = true;
      if (this.game.weight.grudges.get(p.id)?.by === foeOf(old.deal) && old.deal >= EVEN) t.forgave = foeOf(old.deal);
      this.say(p.id, REFUSED, 8, {}, 0.2);
    }
    else if (p.deal === Deal.paid) this.say(p.id, n ? PAID_N : PAID, 8, { n }, 1.5);
    if (p.deal === Deal.tell || p.deal === Deal.steal) this.owes.set(p.id, this.game.world.time + 6);
  }

  /** What it wants, said once it has let that sink in. */
  private dun(w: World): void {
    for (const p of w.players) {
      if (p.role !== 'traitor' || p.deal !== Deal.paid || this.taughtCry.has(p.id) || ownOffer(w, p)?.does !== 'scream') continue;
      this.taughtCry.add(p.id);
      this.say(p.id, CRY, 7, {}, 1, 12);
    }
    for (const [id, at] of this.owes) {
      if (w.time < at) continue;
      this.owes.delete(id);
      const { deal } = w.players[id];
      if (deal === Deal.tell || deal === Deal.steal) this.say(id, deal === Deal.tell ? WANT_TELL : WANT_STEAL, 7, {}, 0, 12);
    }
  }

  /** Only the traitor ever hears these. */
  private tempt(w: World): void {
    if (w.time < this.temptAt) return;
    const p = w.players.find((q) => q.role === 'traitor');
    if (!p || p.status !== 'up' || w.sailing > 0) return;
    if (p.caught) {
      this.temptAt = w.time + 90;
      return this.say(p.id, TEMPT_KNOWN, 3);
    }
    const parts = w.items.filter((i) => isPart(i) && i.holder === IN_BOAT).length;
    if (parts && dist(p, BOAT) < 9) {
      const alone = !w.players.some((q) => q !== p && q.role !== 'killer' && q.status === 'up' && dist(q, p) < 22);
      this.temptAt = w.time + 30;
      return this.say(p.id, alone !== this.rng() < this.game.lieChance ? TEMPT_ALONE : TEMPT_WATCHED, 6);
    }
    this.temptAt = w.time + 55 + this.rng() * 30;
    this.say(p.id, parts && this.rng() < 0.5 ? TEMPT_PARTS : p.deal === Deal.paid ? TEMPT : TEMPT_OWED, 3, { n: parts });
  }

  /** The wrong place it names for a part. It sticks to its lie, for everybody, until it would tell it to somebody who stands there, or the part moves. */
  private decoy(part: number, real: Place, to: Player): Place {
    const old = this.decoys.get(part);
    if (old && dist(old.real, real) === 0 && dist(old.place, to) > 30) return old.place;
    const place = this.pick(PLACES.filter((q) => q !== real && dist(q, to) > 30));
    this.decoys.set(part, { real, place });
    return place;
  }

  /**
   * Half a hint for whoever walks about alone with nothing going on: a riddle about where a part lies.
   * Like everything it says about parts, the hungrier it is the likelier it is wrong. True when it said something.
   */
  private nudge(w: World, p: Player): boolean {
    const { killer } = this.game;
    if (p.carry >= 0 || w.sailing > 0 || w.time < Math.max(50, this.quiet[p.id] + 40) || this.next.has(p.id)) return false;
    if (w.players.some((q) => q !== p && q.status === 'up' && dist(q, p) < (q === killer ? 30 : 15))) return false;
    const others = w.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up');
    const parts = w.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0 && dist(i, p) > 30 && !others.some((q) => dist(q, i) < 15)
      // Not what it has told everybody, nor the same riddle in other words, nor two places for one part within a minute.
      && this.told.get(i.id)?.place !== placeOf(i).name && !this.seen.has(`half${p.id},${i.id},${placeOf(i).name}`)
      && w.time - (this.toldAt.get(`${p.id},${i.id}`) ?? -99) >= 60);
    if (!parts.length) return false;
    const part = this.pick(parts);
    const real = placeOf(part);
    const key = `half${p.id},${part.id},${real.name}`;
    const lie = this.rng() < this.game.lieChance && !this.seen.has(`${key},lie`);
    const { name } = lie ? this.decoy(part.id, real, p) : real;
    const line = this.fresh(HALF) ?? '{Part}. {Riddle}';
    const text = fill(line, { part: part.kind, riddle: RIDDLE[name] ?? name });
    this.seen.add(lie ? `${key},lie` : key);
    this.toldAt.set(`${p.id},${part.id}`, w.time);
    // A computer player solves every other riddle.
    const solved = p.bot && this.rng() < 0.5;
    this.send(p.id, text, { about: part.kind as Sign, ...(solved ? { place: name } : {}) });
    return true;
  }

  /** For those it has not talked to in a while. Only about what they did themselves, or could see. */
  private whisper(w: World): void {
    const alive = w.players.filter((p) => p.role !== 'killer' && (p.status === 'up' || p.status === 'down'));
    const standing = alive.filter((p) => p.status === 'up');
    if (standing.length === 1 && w.players.length > 3 && !this.seen.has('last')) {
      this.seen.add('last');
      this.say(standing[0].id, LAST, 7, {}, 3.5, 14);
    }
    if (alive.length === 2 && standing.length === 2 && w.players.length > 4 && !this.seen.has('two')) {
      this.seen.add('two');
      for (const p of alive) this.say(p.id, TWO_LEFT, 7, {}, 5, 14);
    }
    for (const p of alive) {
      if (p.status === 'up' && p.hiding < 0 && p.id !== this.game.totem.holder && this.nudge(w, p)) continue;
      if (p.status !== 'up' || p.id === this.game.totem.holder || w.time < Math.max(70, this.quiet[p.id] + 75) || this.next.has(p.id)) continue;
      const part = w.items.find((i) => i.holder === p.id && isPart(i));
      const t = this.tales[p.id];
      const pools: [readonly string[], unknown][] = [
        [WHISPER.carrying, part && w.time - (this.heldSince.get(part.id) ?? w.time) > 15], [WHISPER.unmet, !t.carried], [WHISPER.hurt, p.hp === 1], [WHISPER.unhurt, !t.hits && w.time > 150 && this.rng() < 0.5], [ABOUT_KILLER[w.killerLook], w.killerWait <= 0], [WHISPER.any, true],
      ];
      const memory = this.rng() < 0.6 ? this.recall(w, p) : undefined;
      const pool = pools.find(([lines, ok]) => ok && lines.some((l) => !this.used.has(l)))?.[0];
      const line = memory ?? (pool && this.fresh(pool));
      if (line) this.say(p.id, fill(line, { part: part?.kind ?? '' }), 1);
      else this.quiet[p.id] = w.time;
    }
  }

  // --- Things to read ---------------------------------------------------------------------------------------------------------

  private scratch(p: Player): void {
    const spot = HIDING_SPOTS[p.hiding];
    const key = `spot${p.hiding}`;
    if (!spot || spot.kind === 'bush' || spot.kind === 'perch' || this.seen.has(key)) return;
    this.seen.add(key);
    this.say(p.id, SCRATCHED, 3, {}, 1.2, 5);
    const s = this.next.get(p.id);
    if (s?.lines === SCRATCHED) s.by = 'note';
  }

  /** Pages from this match's killer, and from the tour before yours. */
  private layPages(w: World): { x: number; z: number; text: string }[] {
    const posts = DECOR.filter((d) => d.kind === 'note').map((d) => ({ x: d.x, z: d.z, place: nearestPlace(d).name, text: '' }));
    const { home, pages } = DIARY[w.killerLook];
    const at = posts.find((p) => p.place === home) ?? posts[0];
    // How it ended hangs at home.
    const end = this.vary(pages.slice(-2));
    if (at) at.text = end;
    const free = posts.filter((p) => p !== at);
    // Three more pages, the ones unread for longest, in the places the last tour had least to say about.
    free.sort((a, b) => (LAST_TOUR[a.place]?.length ?? 0) - (LAST_TOUR[b.place]?.length ?? 0) || a.x - b.x);
    const rest = pages.filter((l) => l !== end).sort((a, b) => this.age(b) - this.age(a)).slice(0, 3);
    rest.forEach((text, i) => free[i] && free.length - i > 2 && (free[i].text = text));
    for (const p of posts) p.text ||= this.vary(LAST_TOUR[p.place] ?? ['']);
    return posts.filter((p) => p.text);
  }

  private readNotes(w: World): void {
    this.pages ??= this.layPages(w);
    this.pages.forEach((page, i) => {
      for (const p of w.players) {
        if (p.status !== 'up' || p.role === 'killer' || p.hiding >= 0 || dist(p, page) > 2) continue;
        // Only while looking at it, so nobody takes it for the totem's voice.
        if ((page.x - p.x) * Math.sin(p.aim) + (page.z - p.z) * Math.cos(p.aim) < dist(p, page) * 0.4) continue;
        const key = `page${i},${p.id}`;
        if (this.seen.has(key) || w.time < this.quiet[p.id]) continue;
        this.seen.add(key);
        this.used.add(page.text);
        this.send(p.id, page.text, { by: 'note' });
      }
    });
  }

  // --- The end ------------------------------------------------------------------------------------------------------------------

  private ending(): Ending {
    const w = this.game.world;
    const taken = new Set<string>();
    /** The first true thing nobody else's line has said. */
    const choose = (options: [string, unknown, string][]): string => {
      const open = options.filter(([kind, ok]) => ok && !taken.has(kind));
      // Rather a smaller truth than the joke of the last matches again.
      const [kind, , line] = open.slice(0, -1).find(([kind, , line]) => this.age(line) > 3 && (this.#stale.get(`#${kind}`) ?? 9) > 1) ?? open[0] ?? options.at(-1)!;
      taken.add(kind);
      this.used.add(this.shape(line)).add(`#${kind}`);
      return line;
    };
    const lines = w.players.map((p) => choose(this.fate(p)));
    const last = this.lastWord();
    this.used.add(this.shape(last));
    return { lines, last };
  }

  /** True things about one player's match, the best ones first. */
  private fate(p: Player): [kind: string, ok: unknown, line: string][] {
    const w = this.game.world;
    const t = this.tales[p.id];
    const name = (id: number) => w.players[id].name;
    const guests = w.players.filter((q) => q.role === 'survivor');
    const away = guests.filter((q) => q.status === 'escaped');
    // Whoever is off the island, the traitor too.
    const sailed = w.players.filter((q) => q.status === 'escaped');
    const traitor = w.players.find((q) => q.role === 'traitor');
    const totemHere = this.game.totem.holder === p.id;
    const { acts } = this.game.weight;
    const did = (what: What) => acts.find((a) => a.what === what && a.by === p.id);
    const had = (what: What) => acts.find((a) => a.what === what && a.to === p.id && a.by !== p.id);
    const even = acts.find((a) => a.why === 'even' && a.by === p.id);
    const whom = (a: Act | undefined, way: 'by' | 'to') => (a ? name(a[way]) : '');
    // Told on them first, and helped them up after.
    const pitied = acts.find((a) => a.what === 'back' && a.by === p.id && acts.some((b) => b.what === 'told' && b.by === p.id && b.to === a.to && b.at < a.at));
    if (p.role === 'killer') {
      const kept = guests.length - away.length;
      const all = kept + sailed.length;
      const n = big(count(kept));
      const by: Record<KillerLook, [string[], string[], string[]]> = {
        fisherman: [['Every net full. The table is laid.', 'A plate for everyone. Nobody touched the fish.'], ['Nothing in the nets. It will want to know why.', 'Went back to the boat with an empty bucket.'],
          [`Kept ${count(kept)} of ${count(all)}. It asked about the other${all - kept > 1 ? 's' : ''}.`, 'Set the table for all of them. Some chairs are empty.', `${n} in the net. It ate standing up.`]],
        clown: [['Full house. Nobody left early.', 'Took a bow. Then another. Is still bowing.'], ['They walked out before the end.', 'Played to an empty tent. Again.'],
          [`${n} stayed for the whole show.`, `${n} in the front row. Hands sorted.`]],
        hermit: [['Has company for breakfast at last.', 'Nobody missed the boat alone this time.'], ['Watched another boat leave without him.', 'Waved at the boat. Nobody waved back.'],
          [`${n} missed the boat. He\'s showing them round.`, `${n} staying on. He gave up his good tent.`]],
        junkman: [['Kept the whole set. Nothing missing.', 'Every one of them on the shelf.'], ['The boat went with all its parts. He has an empty shelf.', 'Lay very still. Nobody picked him up.'],
          [`${n} for the shelf. Labels to follow.`, `Kept ${count(kept)} of ${count(all)}. He hates an open set.`]],
      };
      return [['killer', true, this.vary(by[w.killerLook][!sailed.length ? 0 : kept === 0 ? 1 : 2])]];
    }
    if (p.role === 'traitor') {
      const helper = t.savedBy.length ? name(t.savedBy[0]) : '';
      return [
        ['taken', did('taken') && did('told'), `Sold ${whom(did('told'), 'to')}. Got thrown off the boat anyway.`],
        ['taken', did('taken'), this.vary(['Sat down in the boat. The totem had other plans.', 'Had a seat. The totem wanted it back.'])],
        ['pitied', pitied, `Sold ${whom(pitied, 'to')}. Then went back for ${whom(pitied, 'to')}. Awkward.`],
        ['even', even, `Sold ${whom(even, 'to')}. ${whom(even, 'to')} started it.`],
        ['told', did('told') && (this.tales[did('told')!.to].downAt?.time ?? 0) > did('told')!.at && w.players[did('told')!.to].status !== 'escaped', `Told him where ${whom(did('told'), 'to')} was. He found ${whom(did('told'), 'to')}.`],
        ['stopped', did('stopped'), 'Stopped the boat. If I can\'t, nobody can.'],
        ['cried', did('cried') && !t.stole.length, 'Screamed for help. Was fine.'],
        ['t0', p.caught && t.stole.length, `Stole the ${t.stole.at(-1)}. Got caught. Says it was Dave.`],
        ['t1', away.length === 0 && p.status === 'escaped' && !p.seat, 'Took the boat alone, as agreed. Waved.'],
        ['sold', t.stole.length && helper, `Stole the ${t.stole[0]}. ${helper} still stopped to help.`],
        ['t3', t.stole.length && p.status === 'escaped' && away.length, `Stole the ${t.stole[0]}, then sat down with everyone else.`],
        ['t4', t.stole.length, `Stole the ${t.stole[0]}. Helped look for it.`],
        ['t5', p.status === 'ghost', 'Made a deal with the totem. Was eaten anyway.'],
        ['sold', helper, `Sold everyone. Was saved by ${helper} anyway.`],
        ['t7', !sailed.length, 'Sold everybody for a seat on a boat. It never left.'],
        ['t8', p.status === 'escaped' && !p.seat, 'Took the deal, then took the boat. Nobody has asked yet.'],
        ['t9', true, 'Betrayed everyone. Still here.'],
      ];
    }
    const saved = t.saved.filter((id, i, all) => all.indexOf(id) === i);
    const ungrateful = saved.find((id) => w.players[id].status === 'escaped');
    const behind = guests.find((q) => q !== p && q.status !== 'escaped' && q.status !== 'up');
    const sold = traitor && saved.includes(traitor.id);
    const helper = t.savedBy.map((id) => w.players[id]).findLast((q) => q.status !== 'escaped');
    // The same part twice, because it was stolen in between, is one part.
    const kinds = [...new Set(t.fitted)];
    /** Lay in the boat when it left. */
    const lay = this.before[p.id].status === 'down';
    if (p.status === 'escaped') {
      return [
        ['flew', p.seat, this.vary(['Went up. Everyone else got smaller.', 'Left by air. Heard the engine from above. Or something.', 'Has a very good view of who is still down there.'])],
        ['forgave', had('told')?.by === t.forgave, `Forgave ${whom(had('told'), 'by')}. Was sold by ${whom(had('told'), 'by')}. Got home.`],
        ['noble', t.no && had('told'), `Said no to the totem. ${whom(had('told'), 'by')} said yes. Got home.`],
        ['soldby', had('told'), `Sold by ${whom(had('told'), 'by')}. Got home anyway.`],
        ['aboard', totemHere, this.vary(['Took the totem home. Nobody checked the bag.', 'Brought back a souvenir. It\'s asking about dinner.'])],
        ['sold', sold, `Saved ${traitor?.name}. Didn\'t know. Knows now.`],
        ['confessed', did('confessed'), `Took the deal. Confessed to ${whom(did('confessed'), 'to')}. Got home.`],
        ['leaver', did('left'), `Left early. ${whom(did('left'), 'to')} watched the lights go.`],
        ['back', t.ghostAt, this.vary(['Died once. Didn\'t care for it.', 'Was eaten. Came back. Wants a partial refund.', 'Got home. Still a bit see-through.'])],
        ['alone', sailed.length === 1 && guests.length > 2, this.vary(['Got away alone. Tells it as a team effort.', 'One of a group of ' + count(guests.length) + '. Takes single rooms now.'])],
        ['owes', helper, `${helper?.name} came back for you. ${helper?.name} is still there.`],
        ['late', !lay && t.downAt && w.time - t.downAt.time < 100, 'Went down late. Got up later. Got home.'],
        ['scrape', p.hp === 1 && t.hits, this.vary(['Made the boat with one good leg. Not saying whose.', 'One heart left. It was the good one.'])],
        ['fixer', kinds.length >= 2, this.vary([`Fitted the ${kinds[0]} and the ${kinds[1]}. Nobody said thanks.`, 'Never fixed a boat before. Never will again.'])],
        ['saver', saved.length, this.vary([`Went back for ${saved.map(name)[0]}. Would like that noted.`, `Saved ${saved.map(name)[0]}. Has brought it up twice already.`])],
        ['lift', lay && t.lift >= 0, `Went home over ${name(Math.max(0, t.lift))}'s shoulder. Asked for a refund.`],
        ['fed', t.fed >= 3, `Fed it ${times(t.fed)}. It never once said goodbye.`],
        ['savedby', t.savedBy.length, `Died ${times(t.downs)}, nearly. ${name(t.savedBy[0] ?? 0)} kept saying no.`],
        ['cupboard', t.hidden > 45, `Spent ${plenty(Math.max(1, Math.round(t.hidden / 60)), 'minute')} in hiding. No regrets.`],
        ['part', t.fitted.length, this.vary([`Found the ${t.fitted[0]}. Found the exit.`, `Carried the ${t.fitted[0]} across an island. Kept the receipt.`])],
        ['left', behind, `Got away. Mentioned ${behind?.name} two days later.`],
        ['bonk', t.bonks, this.vary([`Hit him with a coconut and lived.`, 'Threw a coconut at him. Will throw at parties.'])],
        ['clean', t.hits === 0, this.vary(['Not a scratch. Very quiet about it.', 'Not a scratch. Says it was mostly teamwork.'])],
        ['home', true, this.vary(['Went home. Left a one star review.', 'Home by breakfast. Still sleeps with the light on.', 'Went home. Next year, mountains.', 'Home safe. Doesn\'t eat coconut any more.'])],
      ];
    }
    const d = t.downAt;
    const died = p.status === 'ghost' || p.status === 'down';
    const first = died && !w.players.some((q) => q !== p && this.tales[q.id].ghostAt && this.tales[q.id].ghostAt < t.ghostAt) && t.ghostAt > 0;
    return [
      ['betrayed', ungrateful !== undefined, this.vary([`Saved ${name(ungrateful ?? 0)}. ${name(ungrateful ?? 0)} left.`, `Went back for ${name(ungrateful ?? 0)}. ${name(ungrateful ?? 0)} waved from the boat.`])],
      ['forgave', had('told')?.by === t.forgave, `Forgave ${whom(had('told'), 'by')}. ${whom(had('told'), 'by')} sold them.`],
      ['noble', t.no && had('told'), `Said no to the totem. ${whom(had('told'), 'by')} said yes.`],
      ['noble', t.no && had('left'), `Wouldn\'t sell ${whom(had('left'), 'by')}. ${whom(had('left'), 'by')} didn\'t wait.`],
      ['leftby', had('left'), `${whom(had('left'), 'by')} didn\'t wait.`],
      ['soldby', died && had('told'), `${whom(had('told'), 'by')} told him where to look.`],
      ['confessed', did('confessed'), `Took the deal. Confessed to ${whom(did('confessed'), 'to')}. Stayed.`],
      ['gave', died && did('gave'), `Gave ${whom(did('gave'), 'to')} lunch.`],
      ['close', died && d && d.left < 12, `Fell ${count(steps(d?.left ?? 0))} steps from the boat.`],
      ['sold', sold, `Saved ${traitor?.name}. That was the traitor.`],
      ['missed', !died && dist(p, BOAT) < 32 && w.players.some((q) => q.status === 'escaped' && !q.seat), `${big(count(steps(dist(p, BOAT))))} steps from the boat. ${w.killerLook === 'hermit' ? 'That\'s how the hermit started.' : this.vary(['Counts them at night.', 'Went back for a towel.', 'Will not discuss it.'])}`],
      ['ready', died && d && d.left > 30 && d.time > this.readyAt && this.game.parts.every((i) => i.holder === IN_BOAT), this.vary(['The boat was ready. The legs weren\'t.', 'Saw the boat finished. Was finished first.', 'Packed for home. Unpacked by somebody else.'])],
      ['twice', p.status === 'ghost' && t.downs > 1 && t.ghostAt && this.rose.has(p.id), 'Died twice. Got no better at it.'],
      ['watched', p.status === 'ghost' && sailed.length, this.vary(['Watched the boat leave. Through your own hands.', 'Waved at the boat. Nobody could see it.'])],
      ['threw', died && t.threw > 1, 'Threw the totem away. It kept coming back.'],
      ['held', died && d?.totem, this.vary(['Went down holding the totem. It asked for a napkin.', 'Held the totem to the end. It let go first.', 'Kept both hands on the totem. Should have used the legs.'])],
      ['part', died && d?.part, this.game.parts.filter((i) => i.holder !== IN_BOAT).length === 1 ? `Had the ${d?.part}. Nearly had the boat.` : `Had the ${d?.part}. Took it for a walk.`],
      ['found', died && d?.hiding, this.vary(['Found the perfect hiding place. So did he.', 'Hid very well. Breathed very loudly.'])],
      ['used', t.fitted.length && sailed.length, this.vary(['Fixed the boat. It left without you.', 'Did the repairs. Missed the trip.'])],
      ['fixer', t.fitted.length && !sailed.length, this.vary([...(this.game.boatReady() ? ['Fixed a boat. It still looks lovely at the dock.'] : [`Fitted the ${t.fitted[0]}. The rest of the boat never came.`]), 'Good with engines. Less good with corners.', `Left behind: one ${t.fitted[0]}, properly fitted.`])],
      ['fed', died && t.fed >= 2, this.vary([`Fed it ${times(t.fed)}. It ate you anyway.`, 'Kept it well fed. Was dessert.', 'Fed the totem all night. It misses the service.'])],
      ['downs', died && t.downs >= 2, `Got up ${times(t.downs - 1)}. Should have stayed down.`],
      // Who has come back died before, and may have been the first.
      ['first', first && !this.rose.size, this.vary([`First to go. Somebody has to be.`, 'Out first. Missed all the running.'])],
      ['cupboard', t.hidden > 40, this.vary(['Hid all night. The night was longer.', 'Knows every hiding place on the island.'])],
      ['bonk', t.bonks, this.vary(['Hit him with a coconut. He remembered.', 'Very good aim. Very short legs.', 'Won the coconut fight. Lost the other one.'])],
      ['near', died && d, this.vary([`Last seen near the ${d?.place}. Still there, on quiet nights.`, `Left one flip-flop near the ${d?.place}.`])],
      ['stays', true, this.vary(['Lives here now. Has opinions about new arrivals.', 'Still waiting at the dock. Lovely evenings.', 'Has started talking to a stone head. It started first.'])],
    ];
  }

  private lastWord(): string {
    const w = this.game.world;
    const guests = w.players.filter((p) => p.role === 'survivor');
    const stayed = guests.filter((p) => p.status !== 'escaped');
    // The traitor too.
    const sailed = w.players.filter((p) => p.status === 'escaped').length;
    const holder = w.players[this.game.totem.holder];
    const fed = this.tales.reduce((n, t) => n + t.fed, 0);
    if (holder?.status === 'escaped' && sailed === 1) return this.vary([`Just us now, ${holder.name}. Is there a buffet?`, `${holder.name} and me. I give it a week.`]);
    if (holder?.status === 'escaped') return this.vary(['So. Which one of you has the biggest kitchen?', holder.seat ? 'I have never been up. What do birds taste like?' : 'Lovely boat. How many people live in your town?']);
    if (stayed.length === 0) return this.vary(['Fine. Go. Tell your friends about me.', 'Empty beds again. I\'ll have the brochure reprinted.', 'All of them? He\'s going to be unbearable.']);
    if (!sailed) {
      const sit: Record<KillerLook, string> = { fisherman: 'Sit. Everyone\'s here.', clown: 'And that\'s the show. Nobody left early.', hermit: 'Unpack. All of you.', junkman: 'Nothing thrown away. That\'s how I like it.' };
      return this.vary([sit[w.killerLook], ...(fed ? ['Same time next week. New boat, same company.', 'That was lovely. Who\'s next?'] : ['All I wanted was a coconut.'])]);
    }
    if (stayed.length === 1) return this.vary([`${stayed[0].name} stayed. We\'re going to get on so well.`, `One for me. Hello, ${stayed[0].name}.`]);
    return fed ? this.vary([`${big(count(stayed.length))} stayed. I\'ll put the kettle on.`, sailed > 1 ? 'Some left. I\'d already named them.' : 'One got away. I\'d already named that one.', 'I kept the slow ones. They\'re better company.', sailed > 1 ? 'A few got out. It happens to every hotel.' : 'Only one checked out. Lovely season.', 'The rest of you may keep your rooms.'])
      : this.vary(['Nobody fed me. Not once. I noticed.', 'Nobody brought me lunch. So I had guests.']);
  }
}

/** Dozens of shapes are asked for in one tick, the same ones again and again, so they are kept until somebody has another name. Not in Story: that is saved. */
let named: string[] = [];
/** Every name and number, the longest first. */
let blanks: string[] = [];
const shapes = new Map<string, string>();
function shapeOf(line: string, names: string[]): string {
  if (names.length !== named.length || names.some((n, i) => n !== named[i])) {
    named = names;
    shapes.clear();
    blanks = [...new Set([...names, 'fuel can', 'battery', 'propeller', ...NUMBERS, ...NUMBERS.map(big)])].sort((a, b) => b.length - a.length);
  }
  let shape = shapes.get(line);
  if (shape === undefined) shapes.set(line, (shape = blanks.reduce((l, w) => (l.includes(w) ? l.split(w).join('*') : l), line.replace(/\d+/g, '*'))));
  return shape;
}

/** The host's browser remembers its last six matches, so an evening repeats itself as little as it can. Tests have no window and no memory. */
const read = () => (typeof window === 'undefined' ? [] : (JSON.parse(localStorage.getItem('told') ?? '[]') as string[][]));
/** How many matches ago each line was last used. */
function memory(): Map<string, number> {
  try {
    const old = read();
    return new Map(old.flatMap((lines, i) => lines.map((l): [string, number] => [l, old.length - i])));
  } catch {
    return new Map();
  }
}
function remember(used: Set<string>): void {
  try {
    if (typeof window === 'undefined') return;
    const last = read().slice(-5);
    localStorage.setItem('told', JSON.stringify([...last, [...used]]));
  } catch {
    // A full or forbidden store only means it may repeat itself.
  }
}

const copy = (p: Player): Before => ({
  status: p.status, hp: p.hp, hiding: p.hiding, carry: p.carry, food: p.food, limp: p.limp, hold: p.hold, bot: p.bot, caught: p.caught, role: p.role, deal: p.deal, dealTime: p.dealTime, snared: p.snared, heldBy: p.heldBy,
});
