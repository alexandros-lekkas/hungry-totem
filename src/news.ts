/**
 * What changed, newest first, in a player's words. The sheet behind "New" shows it (whatsnew.ts).
 *
 * To add an update: copy the first block and change it.
 * - `name`: the version. 0.39 comes after 0.38, a small mend between them is 0.38.1. `day`: when it went live. `from`: the `to` of the block below. `to`: the last commit before the one that adds this block
 *   (a commit cannot know its own number). Both have to be on main: `node tools/releases.mjs` makes the
 *   tag and the page that "View release" leads to, as soon as the version is pushed.
 * - `points`: three to seven short sentences, the biggest first: what a player notices, not how it was made. Nothing that spoils a traitor's trick.
 * - `pictures`: one to three from the real game, each used once, no real person's name in them. Make them with
 *   `python3 tools/newspic.py <name> <shot>`, or `<name> <before> <after>` for both in one picture: public/news/<name>.webp, 960x540.
 * test/news.test.ts checks all of this.
 */
export interface News { name: string; day: string; from: string; to: string; points: string[]; pictures: string[] }

export const REPOSITORY = 'https://github.com/alexandros-lekkas/hungry-totem';
/** The page of one version. tools/releases.mjs makes it. */
export const release = ({ name }: News): string => `${REPOSITORY}/releases/tag/v${name}`;
/** Every line that changed, for that page. */
export const changes = ({ from, to }: News): string => `${REPOSITORY}/compare/${from}...${to}`;

export const NEWS: News[] = [
  {
    name: '0.39', day: '2026-12-25', from: '631330ed', to: '97d2d839',
    points: [
      'The host can pick who is the killer next, or leave it to the dice.',
      'Carved masks in the post office: one friend describes, another finds.',
      'Ghosts have gestures too, for each other to see.',
      'Whoever plays keeps their name until the match is over.',
      'The stairs at the look-out and the hospital are real stairs now.',
      'The totem looks aside at some of what it says.',
      'Whoever starts a match at once hears it from the beginning.',
    ],
    pictures: ['masks', 'stairs'],
  },
  {
    name: '0.38', day: '2026-12-25', from: '69eaa872', to: '631330ed',
    points: [
      'A ghost sees in hearts how many scares are left until it is back.',
      'The room shows who has been the killer this evening, and who is still to come.',
      'The room says whom you wait for, and has a button for emotes.',
      'Whoever is knocked down in deep water floats, so friends can see them.',
      'Of any three nights at least one holds a riddle.',
      'Weak machines find a picture they can manage by themselves.',
      'Friends no longer jump after the host’s page stood still.',
    ],
    pictures: ['hearts', 'waiting'],
  },
  {
    name: '0.37', day: '2026-12-24', from: 'ae6a62f6', to: '69eaa872',
    points: [
      'A friend who is down is carried over your shoulder.',
      'A crate, barrel or log thrown at the killer knocks him down.',
      'Nobody is told who robbed the boat until they see it.',
      'The Clown is harder to tell from the friend whose face he wears.',
      'The gulls on the pier fly up when somebody comes. Creep, and they only stare.',
      'The friend on the last card wears a garland until their lantern goes out.',
      'Friends whose networks do not reach each other are told what to try.',
    ],
    pictures: ['shoulder', 'gulls'],
  },
  {
    name: '0.36', day: '2026-12-24', from: 'b26ad797', to: 'ae6a62f6',
    points: [
      'The signs over things have colour and show what is there and what to press.',
      'What’s new tells every update in points, with pictures.',
      'The camera rests when you do.',
      'Whoever crawls or falls bends like a real body.',
      'You hear what happened: the motor dies, a snare clacks, the boar crashes.',
      'Names of friends in a row no longer cover each other.',
      'On a phone held upright the killer’s signs stand above your thumbs.',
    ],
    pictures: ['signs'],
  },
  {
    name: '0.35', day: '2026-12-24', from: 'cde9359b', to: 'b26ad797',
    points: [
      'On a trackpad you grab with Q and hit with R.',
      'Friends wait three minutes for a host who is in another app.',
      'Start is quicker from the second match on.',
      'In the post office you understand your friends through the wall.',
      'The totem names the locked house when a boat part is in it.',
      'Who comes late hears the others, and is heard, as soon as a match is over.',
      'On an iPhone the game opens with the totem, not with an empty screen.',
    ],
    pictures: ['trackpad'],
  },
  {
    name: '0.34', day: '2026-12-24', from: 'deb95d72', to: 'cde9359b',
    points: [
      'Your first match shows you how to walk and how to look round.',
      'Play comes first: nobody is put into the tutorial any more.',
      'On a phone you can press buttons with a second finger.',
      'The screen of your phone stays on in a room.',
      'The room goes on when the host leaves while friends are still loading.',
      'On an iPhone the way to the home screen stays until you close it.',
    ],
    pictures: ['firststeps'],
  },
  {
    name: '0.33', day: '2026-12-24', from: 'b7ad0b54', to: 'deb95d72',
    points: [
      'Leaves right before the camera glide out of your way.',
      'Reload in a full room and your place is still yours.',
      'Come in late and you get the body of somebody who left.',
      'Helping a friend up at the helm no longer sends the boat off.',
      'After Start the page answers sooner.',
      'A match no longer races to catch up after a hitch.',
    ],
    pictures: ['leaves'],
  },
  {
    name: '0.32', day: '2026-12-24', from: '6d2266ac', to: 'b7ad0b54',
    points: [
      'As the killer, stand still: steps you hear show as mist and footprints.',
      'The camera stays out of boulders, roofs and the pier.',
      'The wheel of emotes shows all eight again.',
      'You no longer wait behind the loading picture while the others play.',
      'Nobody can keep a boat part out at sea: it washes ashore.',
      'Computer friends swim out for parts.',
      'Nobody starts right behind a friend’s back.',
    ],
    pictures: ['mist', 'rock', 'wheel'],
  },
  {
    name: '0.31', day: '2026-12-24', from: 'ee5674d1', to: '6d2266ac',
    points: [
      'Whoever opened the room can leave: the match goes on.',
      'Voices go on too while a friend takes over.',
      'The room stays open when the connection is bad.',
      'Friends on a slow line get in.',
      'Whoever reloads finds the others again.',
      'The chase music stops when a match is called off.',
    ],
    pictures: ['room'],
  },
  {
    name: '0.30', day: '2026-12-24', from: 'd93047f8', to: 'ee5674d1',
    points: [
      'The boat glows through the mist while its engine runs.',
      'Boat parts never end up under the ground.',
      'An award shows the one it names.',
      'No two friends look the same.',
      'You can type your name as soon as you come in.',
    ],
    pictures: ['glow', 'award'],
  },
  {
    name: '0.29', day: '2026-12-24', from: 'bece086d', to: 'd93047f8',
    points: [
      'The killer’s camera is steady in front of houses and in the tent.',
      'You get twice the time when every real player is down.',
      'The totem no longer sends the killer after the same person again and again.',
      'The lesson about coconuts always ends.',
      'On a phone on its side, signs no longer cover the totem’s words.',
    ],
    pictures: ['porch'],
  },
  {
    name: '0.28', day: '2026-12-24', from: 'ff0c30d4', to: 'bece086d',
    points: [
      'Knock the killer down: a ring shows how long he stays there.',
      'What’s new has pictures.',
      'The Hermit reads “Unseen” only when nobody can see him.',
      'Ghosts no longer give a disguised killer away.',
    ],
    pictures: ['ring'],
  },
  {
    name: '0.27', day: '2026-12-24', from: 'bef27684', to: 'ff0c30d4',
    points: [
      'No hint says any more that a click throws the musket away.',
      'The totem never tells you the same riddle twice.',
      'Only the one being helped up sees the ring fill.',
      'The totem speaks to the one it means.',
      'The bush keeps its sign until you have hidden twice.',
      'The totem’s offer on your first night stands alone on the screen.',
    ],
    pictures: ['musket'],
  },
  {
    name: '0.26', day: '2026-12-24', from: 'b34505bb', to: 'bef27684',
    points: [
      'Nothing is drawn over the one the killer strikes at.',
      'The Clown’s hammer no longer hides what is in front of him.',
      '“Stand still” shows only when it helps.',
    ],
    pictures: ['hammer'],
  },
  {
    name: '0.25', day: '2026-12-24', from: '0445ba1c', to: 'b34505bb',
    points: [
      'The last ten seconds before the boat leaves count down in figures.',
      'The killer sees whom he hits.',
      'A killer who joined a room is no longer pulled along by his own blow.',
    ],
    pictures: ['seconds'],
  },
  {
    name: '0.24', day: '2026-12-24', from: 'd864ed89', to: '0445ba1c',
    points: [
      'Trails go round cliffs instead of up them.',
      'There is a way out of every pit.',
      'The sea has an end: nobody swims off for ever.',
    ],
    pictures: ['cliff'],
  },
  {
    name: '0.23', day: '2026-12-24', from: 'dec6d072', to: 'd864ed89',
    points: [
      'The show at the end tells the match in numbers.',
      'The awards are fairer.',
      'The show also comes when the host’s computer is slow.',
      'A key pressed too early no longer throws what you hold.',
    ],
    pictures: ['numbers'],
  },
  {
    name: '0.22', day: '2026-12-24', from: '58d3d3be', to: 'dec6d072',
    points: [
      'The dead can lift what lies about and throw it at the killer.',
      'A ghost is one clear shape.',
      'What they throw flies where they look.',
    ],
    pictures: ['ghost', 'hurl'],
  },
  {
    name: '0.21', day: '2026-12-24', from: '617f3e76', to: '58d3d3be',
    points: [
      'From your third match on there are powder kegs: light one, throw it, run.',
      'A dot shows when a coconut or a shot will hit.',
      'The boat rocks when you jump in, and its engine starts with a bang.',
      'A place the totem names lights up on the map.',
      'A padlock on the map marks the locked house.',
      'Under a red moon you see the ground clearly.',
      'It runs faster on weak computers.',
    ],
    pictures: ['keg', 'aim', 'padlock'],
  },
  {
    name: '0.20', day: '2026-12-24', from: '3f7a1ca7', to: '617f3e76',
    points: [
      'Every night is different, and the totem says how.',
      'Some nights a boat part is locked in a house, behind a riddle.',
      'Its lock has drums to turn or slides to look at.',
      'The boar and the crate from the sky come earlier.',
    ],
    pictures: ['lock', 'drums'],
  },
  {
    name: '0.19', day: '2026-12-24', from: '3f46c483', to: '3f7a1ca7',
    points: [
      'With eight players, everybody has a place on the pier.',
      'The killer hits whom you aim at.',
      'The nearest friend comes to help you up.',
      'Pause really pauses when you play alone.',
      'Keys are named right on French and German keyboards.',
      'Phone buttons no longer lie on top of each other.',
      'It downloads less and runs faster on weak computers.',
    ],
    pictures: ['strike'],
  },
  {
    name: '0.15', day: '2026-12-24', from: 'b8ff6485', to: '3f46c483',
    points: [
      'Whoever helps you up kneels beside you.',
      'The last act has music of its own, and it stops when the killer comes.',
      'The room goes on even when a second host leaves.',
      'A match always comes to its end.',
      'Your settings are still there after a reload.',
      'A disguised Clown is no longer given away.',
    ],
    pictures: ['helped'],
  },
  {
    name: '0.12', day: '2026-12-24', from: '89b1a1b6', to: 'b8ff6485',
    points: [
      'Every match ends with a show: betrayals and awards.',
      'One boat part missing? Moths fly from your lantern towards it.',
      'A killer who waits at the boat is told to leave, and how long he has.',
      'A friend takes over when the host leaves during the results.',
    ],
    pictures: ['show', 'moths'],
  },
  {
    name: '0.10', day: '2026-12-24', from: '236e763b', to: '89b1a1b6',
    points: [
      'Hide too long and you start to cough. The killer hears where.',
      'As the killer, stand still and you see footsteps in the dark.',
      'Nobody can end a match any more once the engine runs.',
      'The game comes back softly after a friend has spoken.',
      'Feet stand firmly on the ground.',
    ],
    pictures: ['cough', 'boots'],
  },
  {
    name: '0.7', day: '2026-12-23', from: 'c6fdfda5', to: '236e763b',
    points: [
      'The totem has a face when it makes you an offer.',
      'The camera stays out of waves and flames.',
      'You see when a throw helps and why you are slow.',
      'The first night teaches you the coconut.',
      'A killer who camps at the boat is warned, then the ground takes him.',
      'There is lava in the crater.',
      'The host can end a match.',
    ],
    pictures: ['face', 'waves'],
  },
  {
    name: '0.4', day: '2026-12-23', from: 'd015d24c', to: 'c6fdfda5',
    points: [
      'A new home screen, and it runs smoothly.',
      'New bridges: one of rope and boards, one of stone.',
      'The survivors look more like themselves.',
      'The sound is calmer.',
      'A match that nobody plays any more ends by itself.',
    ],
    pictures: ['home', 'bridge'],
  },
  {
    name: '0.2', day: '2026-12-23', from: '92392af0', to: 'd015d24c',
    points: [
      'A card tells you who you are and what you can do.',
      'Your face shows when it hurts.',
      'Nobody is frozen when the host leaves.',
      'The microphone is red while it is off.',
      'The pause menu fits a phone on its side.',
    ],
    pictures: ['role', 'pain'],
  },
  {
    name: '0.0.46', day: '2026-12-23', from: 'b1c002bb', to: '92392af0',
    points: [
      'Watch the best moments again and share them.',
      'A new moon.',
      'The picture no longer bobs with every step.',
      'Lost boat parts come back.',
      'Change your name and your character while you wait for friends.',
      'You understand your friends better, with a quiet microphone too.',
      'People get up, hide and help each other without jumps.',
    ],
    pictures: ['best', 'moon'],
  },
  {
    name: '0.0.39', day: '2026-12-23', from: '6d96fefe', to: 'b1c002bb',
    points: [
      'You hear your friends, even in a chase: the game goes quiet while they speak.',
      'Nobody trembles any more.',
      'Guests are no longer pulled back while they run.',
      'You feel it when a blow lands.',
      'The killers walk like killers.',
      'What’s new is in the menu.',
    ],
    pictures: ['chase', 'behind'],
  },
  {
    name: '0.0.35', day: '2026-12-23', from: '2035d39a', to: '6d96fefe',
    points: [
      'Hurt? The totem heals you if you sell a friend. Or stay loyal.',
      'You see yourself from behind. First person is still in the settings.',
      'On a phone it fills the screen and fits small ones too.',
      'Clues lead right up to every boat part.',
      'There are new rooms indoors, and a calmer camera in them.',
    ],
    pictures: ['offer', 'view'],
  },
  {
    name: '0.0.29', day: '2026-12-23', from: '6d1b6588', to: '2035d39a',
    points: [
      'Some nights there is a boar, and some nights a crate falls from the sky.',
      'Every killer has a trick of his own. The Fisherman comes out of the water.',
      'Hide in a locker and look out through its doors.',
      'The jungle is fuller, with a camp among the trees.',
      'A shot from the musket stuns.',
      'A killer who waits at the boat bores the totem and is sent hunting.',
      'You walk faster and swim better.',
    ],
    pictures: ['boar', 'crate', 'locker'],
  },
  {
    name: '0.0.21', day: '2026-12-23', from: '268a00c5', to: '6d1b6588',
    points: [
      'New bodies for the tourists and for all three killers.',
      'Faces react.',
      'Menus of driftwood, and a new logo.',
      'All the settings, and keys you choose yourself.',
      'The camera stays out of walls.',
      'Grass gives way, and punches land.',
      'A match starts in seconds.',
    ],
    pictures: ['people', 'driftwood', 'settings'],
  },
  {
    name: '0.0.11', day: '2026-12-22', from: '52bc88de', to: '268a00c5',
    points: [
      'A new look for the whole island.',
      'Everybody gets a turn as the killer.',
      'Emotes, a tutorial and first person.',
      'New sound: places, killers, chases and endings.',
      'Better falls, hills and stairs.',
      'Matches are fairer.',
    ],
    pictures: ['world', 'killer', 'emotes'],
  },
  {
    name: '0.0.1', day: '2026-12-22', from: '8a9774f2', to: '52bc88de',
    points: [
      'Friends, an island, a boat, and somebody who hunts them.',
      'A new island every round.',
      'Play on your phone.',
      'Play offline after one visit.',
    ],
    pictures: ['islands', 'phone'],
  },
];
