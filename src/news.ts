/**
 * What changed, newest first, in a player's words. The sheet behind "New" shows it (whatsnew.ts).
 *
 * To add an update: copy the first block and change it.
 * - `name`: the version. 0.39 comes after 0.38, a small mend between them is 0.38.1. `day`: when it went live. `from`: the `to` of the block below. `to`: the last commit before the one that adds this block
 *   (a commit cannot know its own number). Both have to be on main: `node tools/releases.mjs` makes the
 *   tag and the page that "View release" leads to, as soon as the version is pushed.
 * - `points`: one to eight short sentences, one line each if possible, the biggest first. The sheet shows five and keeps the rest behind a button: what a player notices, not how it was made. Nothing that spoils a traitor's trick.
 * - `pictures`: up to three from the real game, the first is shown large, each used once, no real person's name in them. Make them with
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
    name: '0.58.0', day: '2026-12-27', from: 'a8598082', to: 'bd9ba040',
    points: [
      'Pins on the map stay where things really are.',
      'If you leave a match, you can come back to your place.',
      'Helping a friend up keeps its progress when you are interrupted.',
      'Whoever comes back to life has a shield for five seconds.',
      'One press throws one coconut.',
      'Ghosts see how to come back, and the radio shows what it needs.',
      'The Hermit sets traps faster and rushes out of hiding.',
      'Your own head and trees block the view less.',
    ],
    pictures: [],
  },
  {
    name: '0.57.0', day: '2026-12-26', from: '90897f8c', to: 'a8598082',
    points: [
      'Clips now have your voice and name in them. You can turn this off in the settings.',
    ],
    pictures: [],
  },
  {
    name: '0.56.0', day: '2026-12-26', from: '4a90aa05', to: '90897f8c',
    points: [
      'On your first night, signs point to a boat part and show where to fit it.',
      'Empty circles show which parts the boat still needs.',
      'The totem glows in the distance and answers when you feed it.',
      'On a phone, you can turn as soon as your thumb touches the screen.',
      'In first person, the view is steadier on stairs.',
    ],
    pictures: [],
  },
  {
    name: '0.55.0', day: '2026-12-26', from: 'e72b253c', to: '4a90aa05',
    points: [
      'The game opens with shorter freezes on phones.',
      'How to play opens without a long pause.',
    ],
    pictures: [],
  },
  {
    name: '0.54.0', day: '2026-12-26', from: 'd9d94669', to: 'e72b253c',
    points: [
      'Leave by balloon and you see yourself fly away.',
      'Settings have three pages: Camera, Audio and Display.',
      'How to play has bigger pictures and clearer names.',
      'The start page and the lobby are easier to use on phones.',
      'After the match everybody\'s numbers stand on one board.',
      'The host can start the next match during the awards.',
    ],
    pictures: ['balloon-wave', 'lesson-cards'],
  },
  {
    name: '0.53.0', day: '2026-12-26', from: 'ce683cb4', to: 'd9d94669',
    points: [
      'With five or six players there are two ways out every night: the boat or the radio.',
      'The card and the map show both.',
    ],
    pictures: ['two-ways-out'],
  },
  {
    name: '0.52.0', day: '2026-12-26', from: 'c8025d94', to: 'ce683cb4',
    points: [
      'You wear your pack lower and kick harder when you swim.',
      'The Hermit’s eyes and the Fisherman’s hook are easier to spot.',
      'The bridges, the wrecked plane and the escape boat have more detail.',
      'The campfire burns brighter and the sea glints along the current.',
      'The musket stays in both hands as you turn.',
    ],
    pictures: ['by-the-fire', 'wreck-at-night'],
  },
  {
    name: '0.51.0', day: '2026-12-26', from: 'cce49d7a', to: 'c8025d94',
    points: [
      'On phones you run by pushing the stick all the way out.',
      'Buttons on phones sit where your thumb is, and the bottom row of signs is gone.',
      'The killer sees how many seconds are left until the hunt.',
      'On iPhones the game fills the whole screen when opened from the home screen.',
    ],
    pictures: ['phone-controls'],
  },
  {
    name: '0.50.0', day: '2026-12-26', from: '3a830be2', to: 'cce49d7a',
    points: [
      'The fishing shack has a proper fish now, glass floats and a lamp.',
      'Key signs are clearer. Moving the mouse no longer looks like a click.',
      'Key signs no longer cover the photos in the post office.',
      'Pick your killer on a page of its own in How to play.',
      'Badges are gone.',
    ],
    pictures: ['fishing-shack', 'walk-look'],
  },
  {
    name: '0.49.0', day: '2026-12-26', from: '6683b3c8', to: '3a830be2',
    points: [
      'The host can pick which killer comes.',
      'In the post office, three frames show the photos you need.',
      'Some nights one of you wakes up beside a bees’ nest or an umbrella.',
      'A killer who runs right into you can hit you now.',
    ],
    pictures: ['pick-killer'],
  },
  {
    name: '0.48.0', day: '2026-12-26', from: 'a0a1b083', to: '6683b3c8',
    points: [
      'A new killer: the Junkman. He lies down as a boat part and waits for you.',
      'A part that breathes and rattles is him. Reach for it and it costs two hearts.',
      'Prizes sit on their stands now instead of floating a little above them.',
      'When you join a friend, killers’ blows no longer stutter just before they hit.',
    ],
    pictures: ['junk-jaw'],
  },
  {
    name: '0.47.0', day: '2026-12-26', from: '3df1cc18', to: 'a0a1b083',
    points: [
      'The computer’s killer climbs after you now: roofs and walls are no longer safe.',
      'If he finds no way up to you, he waits round a corner until you come down.',
      'He no longer stands about while he looks for a way.',
    ],
    pictures: ['climbs-after'],
  },
  {
    name: '0.46.1', day: '2026-12-26', from: '2a6619e6', to: '3df1cc18',
    points: [
      'Nobody becomes a ghost any more while a friend is pulling them up.',
      'The ring around a fallen friend now shows how much time they really have left.',
      'When the host loads a new version, friends now wait up to three minutes for them.',
    ],
    pictures: ['friend-time'],
  },
  {
    name: '0.46.0', day: '2026-12-26', from: '761dc5c7', to: '2a6619e6',
    points: [
      'Seven places have new lights and signs, so you can tell them apart from afar.',
      'Most prizes have a new look, and so do the stands they lie on.',
      'The projector, the radio, the boat’s motor and the cannon’s wheels are new as well.',
    ],
    pictures: ['new-place', 'new-prize'],
  },
  {
    name: '0.45.1', day: '2026-12-26', from: '3a0f4879', to: '761dc5c7',
    points: [
      'The end card of a duel shows how far each of you came.',
      'The crank in the post office stops by itself once the pictures have helped you.',
      'On a phone, the walkie-talkie’s button turns gold while you are heard.',
    ],
    pictures: ['duel-card'],
  },
  {
    name: '0.45.0', day: '2026-12-26', from: '5a2712b4', to: '3a0f4879',
    points: [
      'The big places hold prizes to take along, like a flare, an umbrella or firecrackers.',
      'There is a cannon beside the circus: climb in and let a friend light the fuse.',
    ],
    pictures: ['cannon'],
  },
  {
    name: '0.44.10', day: '2026-12-26', from: 'be78d320', to: '5a2712b4',
    points: [
      'The post office shows three pictures at once, and a wrong plate leaves the light on.',
      'Friends who pull themselves up now get their hands on the stone.',
    ],
    pictures: ['post-office'],
  },
  {
    name: '0.44.9', day: '2026-12-26', from: 'a2c1415a', to: 'be78d320',
    points: [
      'The totem’s riddles are clearer.',
      'When your heart has been calm for a while, your hiding place opens a little.',
    ],
    pictures: [],
  },
  {
    name: '0.44.8', day: '2026-12-25', from: '1151ea84', to: 'a2c1415a',
    points: [
      'When nobody finds a new part, the totem names one you have not seen.',
      'The killer hears you at a puzzle.',
      'In a duel both maps show how sure the hint is.',
      'The old post office shows how it works before it gives the answer.',
    ],
    pictures: ['duel-ring'],
  },
  {
    name: '0.44.7', day: '2026-12-25', from: 'b308c0b3', to: '1151ea84',
    points: [
      'Some parts are a puzzle where they lie: pull off the top log, or turn the arrows.',
      'A house with a riddle has a padlock made of picture tiles.',
      'In a duel the hunter is shown where you are from half a minute on, not at the start.',
    ],
    pictures: ['puzzle-can'],
  },
  {
    name: '0.44.6', day: '2026-12-25', from: '9dc37b17', to: 'b308c0b3',
    points: [
      'Rope loops lie round the parts that are hard to get. You can undo them by hand.',
      'The start card and the totem say that the radio calls the balloon.',
      'Dust and mist no longer break into squares.',
      'Nothing lies on the edge of the lava any more.',
      'With six players, whoever flew away has a seat beside “3 must escape”.',
      'The end says when the traitor does not count.',
    ],
    pictures: ['loops-by-parts'],
  },
  {
    name: '0.44.5', day: '2026-12-25', from: '3bac6843', to: '9dc37b17',
    points: [
      'With six players, three must escape.',
    ],
    pictures: [],
  },
  {
    name: '0.44.4', day: '2026-12-25', from: '22bdd9a5', to: '3bac6843',
    points: [
      'One card at the start shows who you are and what you can do. Then tap Ready.',
      'Pins on the map show where your friends really are.',
      'Phones have a Run button. Out of breath, you must rest before you can run again.',
      'The island is a little smaller, and no trail on the ground leads you to the parts.',
      'A stuck part groans while you work on it, and the killer hears it too.',
      'The Clown’s borrowed face slips after a while. Look closely.',
      'The other ways off the island are easier to see, and no clock hurries whoever stays.',
      'What you earn is now a small badge, not one more hat.',
    ],
    pictures: ['onecard', 'slips', 'badges'],
  },
  {
    name: '0.44.3', day: '2026-12-25', from: '271e30a6', to: '22bdd9a5',
    points: [
      'Friends on different Wi-Fi or on mobile data can join.',
      'Play shows the games that are open: tap one, or host your own.',
    ],
    pictures: ['games'],
  },
  {
    name: '0.44.2', day: '2026-12-25', from: '87a67823', to: '271e30a6',
    points: [
      'Whoever is out of breath heaves now, and no longer shakes.',
    ],
    pictures: [],
  },
  {
    name: '0.44.1', day: '2026-12-25', from: 'b6167b8a', to: '87a67823',
    points: [
      'Two pages before the match: who you are, and how to get away.',
      'The match begins when everybody is ready.',
      'What is special tonight stands on one plank, with a sign and a name.',
      'If your hands reach the top of a ledge, you pull yourself up.',
      'Friends who talk move their mouths.',
      'Hands close round the things they carry.',
      'Moths circle the flame of your lantern, and scatter when you run.',
      'The best moments begin when the killer comes, and last until you see how it ended.',
    ],
    pictures: ['ways', 'ready'],
  },
  {
    name: '0.44', day: '2026-12-25', from: '003c8275', to: 'b6167b8a',
    points: [
      'You see at once what to do: escape the island, and what the boat still needs.',
      'The waiting room no longer goes black when somebody points.',
      'Drop out of a rope loop and you roll back onto your feet.',
      'Let go of a crate in the mill and it lands where you hold it.',
      'In the settings, no word lies on another any more, however small the window.',
      'Leaves no longer grow through the walls of houses.',
    ],
    pictures: ['escape', 'roll'],
  },
  {
    name: '0.43.1', day: '2026-12-25', from: 'bc25976d', to: '003c8275',
    points: ['The camera is much calmer when you run past a tree.'],
    pictures: [],
  },
  {
    name: '0.43', day: '2026-12-25', from: '7207a912', to: 'bc25976d',
    points: [
      'With five or more, a balloon is a second way out on some nights. Call it by radio.',
      'New locked houses, each with its own riddle.',
      'Rope loops lie on the roads, and they catch the killer too.',
      'White birds fly up where the killer runs.',
      'Turn the crank in the observatory, and its table shows where the killer walks.',
      'A cargo ship lies broken on the shore. Pull its rope and run: soon the horn sounds.',
      'The computer killer looks harder, and computer friends come upstairs with you.',
      'Chaos runs more smoothly, and you swim with open hands.',
    ],
    pictures: ['balloon', 'loop', 'mill'],
  },
  {
    name: '0.42', day: '2026-12-25', from: 'b67b4c05', to: '7207a912',
    points: [
      'A duel for two: two rounds, and you swap sides. Pick DUEL in the waiting room.',
      'Chaos: a night on which everything happens at once.',
      'Jump off walls, or catch the edge and pull yourself up.',
      'Climb a tree to hide, until somebody hits the trunk.',
      'Aim the musket: hold the right button, or tap Q.',
      'When the killer is down, carry the totem to him. It swallows him.',
      'The sea pulls you away if you swim out too far.',
      'A film opens the match, and Best moments come at once.',
    ],
    pictures: ['duel', 'chaos', 'walls'],
  },
  {
    name: '0.41', day: '2026-12-25', from: 'f361a979', to: 'b67b4c05',
    points: [
      'Some houses have an upper floor: up the stairs, and down by the balcony.',
      'In your own eyes you have hands of your own, also when you are down and crawl.',
      'Four more chapters of How to play: stop him, save each other, the ghost, the offer.',
      'Best moments are funnier, with your friends’ voices if they say yes.',
      'Your card shows what is special tonight.',
      'The Hermit hides as a plant, and a killer’s eyes come out of the dark first.',
      'Set the lantern down to work with both hands. The sea at night is darker now.',
    ],
    pictures: ['upstairs', 'hands'],
  },
  {
    name: '0.40', day: '2026-12-25', from: '97d2d839', to: 'f361a979',
    points: [
      'How to play is a set of short chapters now, with one for the killer too.',
      'The host sets up the match: normal, gentle, or each thing by hand.',
      'Emotes have voices, and everybody waves, points and dances in their own way.',
      'Wear what happened to you: a cap, a hook, leaves. Hair moves too, from medium up.',
      'The boat tears loose from the pier, and swimmers keep their heads above water.',
      'The red moon says what is different, and signs explain what you point at.',
      'A phone held upright shows more, and slow machines no longer freeze.',
    ],
    pictures: ['board', 'wear'],
  },
  {
    name: '0.39', day: '2026-12-25', from: '631330ed', to: '97d2d839',
    points: [
      'The host can pick who is the killer next, or leave it to the dice.',
      'Carved masks in the post office: one friend describes, another finds.',
      'Ghosts have gestures too, for each other to see.',
      'Names stay as they are until the match is over.',
      'The stairs at the look-out and the hospital are real stairs now.',
      'The totem looks aside at some of what it says.',
      'You hear a match from its very first second.',
    ],
    pictures: ['masks', 'stairs'],
  },
  {
    name: '0.38', day: '2026-12-25', from: '69eaa872', to: '631330ed',
    points: [
      'Ghosts see in hearts how many scares are left until they are back.',
      'The room shows who has been the killer tonight, and who is still to come.',
      'The room tells you whom you are waiting for, and has a button for emotes.',
      'Knocked down in deep water, you float, so friends can see you.',
      'Every third night at least hides a riddle.',
      'Slow computers find a picture they can manage on their own.',
      'Friends no longer jump about after the host’s page stood still.',
    ],
    pictures: ['hearts', 'waiting'],
  },
  {
    name: '0.37', day: '2026-12-24', from: 'ae6a62f6', to: '69eaa872',
    points: [
      'Carry a friend who is down over your shoulder.',
      'Throw a crate, a barrel or a log at the killer to knock him down.',
      'Nobody is told who robbed the boat until they see it.',
      'The Clown is harder to tell from the friend whose face he wears.',
      'The gulls on the pier fly up when somebody comes. Creep, and they only stare.',
      'The friend on the last card wears a garland until their lantern goes out.',
      'If your networks do not reach each other, the game tells you what to try.',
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
      'Come late, and you hear the others, and they hear you, as soon as a match is over.',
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
    name: '0.19', day: '2026-12-24', from: '0fcc75d7', to: '3f7a1ca7',
    points: [
      'With eight players, everybody has a place on the pier.',
      'The killer reads a friend’s name whole or not at all.',
      'With hold to talk the microphone always closes when you let go.',
    ],
    pictures: [],
  },
  {
    name: '0.18', day: '2026-12-24', from: '366aaf5e', to: '0fcc75d7',
    points: [
      'The killer hits whom you aim at.',
      'Keys are named right on French and German keyboards.',
      'It downloads less.',
    ],
    pictures: ['strike'],
  },
  {
    name: '0.17', day: '2026-12-24', from: '3f46c483', to: '366aaf5e',
    points: [
      'The nearest friend comes to help you up.',
      'Pause really pauses when you play alone.',
      'Phone buttons no longer lie on top of each other.',
      'It runs faster on weak computers.',
    ],
    pictures: [],
  },
  {
    name: '0.15', day: '2026-12-24', from: 'f27f81d5', to: '3f46c483',
    points: [
      'Your settings are still there after a reload.',
      'A match always comes to its end.',
    ],
    pictures: [],
  },
  {
    name: '0.14', day: '2026-12-24', from: '96dc71e2', to: 'f27f81d5',
    points: [
      'Whoever helps you up kneels beside you.',
      'A disguised Clown is no longer given away.',
      'Weak machines crackle less.',
    ],
    pictures: ['helped'],
  },
  {
    name: '0.13', day: '2026-12-24', from: 'b8ff6485', to: '96dc71e2',
    points: [
      'The last act has music of its own, and it stops when the killer comes.',
      'The room goes on even when a second host leaves.',
      'A click from before you hid no longer strikes by itself.',
    ],
    pictures: [],
  },
  {
    name: '0.12', day: '2026-12-24', from: '08fb4953', to: 'b8ff6485',
    points: [
      'One boat part missing? Moths fly from your lantern towards it.',
      'A killer who waits at the boat is told to leave, and how long he has.',
      'On a narrow phone all the buttons fit at the end of a match.',
    ],
    pictures: ['moths'],
  },
  {
    name: '0.11', day: '2026-12-24', from: '89b1a1b6', to: '08fb4953',
    points: [
      'Every match ends with a show: betrayals and awards.',
      'A friend takes over when the host leaves during the results.',
    ],
    pictures: ['show'],
  },
  {
    name: '0.10', day: '2026-12-24', from: 'b0e38555', to: '89b1a1b6',
    points: [
      'Nothing you notice: the log finds dull and broken moments.',
    ],
    pictures: [],
  },
  {
    name: '0.9', day: '2026-12-24', from: '08542cdf', to: 'b0e38555',
    points: [
      'Hide too long and you start to cough. The killer hears where.',
      'The game comes back softly after a friend has spoken.',
      'Feet stand firmly on the ground.',
    ],
    pictures: ['cough'],
  },
  {
    name: '0.8', day: '2026-12-24', from: '236e763b', to: '08542cdf',
    points: [
      'As the killer, stand still and you see footsteps in the dark.',
      'Nobody can end a match any more once the engine runs.',
    ],
    pictures: ['boots'],
  },
  {
    name: '0.7', day: '2026-12-23', from: 'c653c428', to: '236e763b',
    points: [
      'The camera stays out of waves and flames.',
      'There is lava in the crater.',
    ],
    pictures: ['waves'],
  },
  {
    name: '0.6', day: '2026-12-23', from: '86d39827', to: 'c653c428',
    points: [
      'The totem has a face when it makes you an offer.',
      'The host can end a match.',
    ],
    pictures: ['face'],
  },
  {
    name: '0.5', day: '2026-12-23', from: 'c6fdfda5', to: '86d39827',
    points: [
      'You see when a throw helps and why you are slow.',
      'The first night teaches you the coconut.',
      'A killer who camps at the boat is warned, then the ground takes him.',
    ],
    pictures: [],
  },
  {
    name: '0.4', day: '2026-12-23', from: '5f3f99e1', to: 'c6fdfda5',
    points: [
      'New bridges: one of rope and boards, one of stone.',
      'The survivors look more like themselves.',
      'The sound is calmer.',
      'A match that nobody plays any more ends by itself.',
    ],
    pictures: ['bridge'],
  },
  {
    name: '0.3', day: '2026-12-23', from: 'd015d24c', to: '5f3f99e1',
    points: [
      'A new home screen, and it runs smoothly.',
      'Slow computers see sparks, smoke and splashes again.',
      'Guests are no longer pulled about by a rolling log.',
    ],
    pictures: ['home'],
  },
  {
    name: '0.2', day: '2026-12-23', from: 'd5c5b6d4', to: 'd015d24c',
    points: [
      'A card tells you who you are and what you can do.',
      'The microphone is red while it is off.',
    ],
    pictures: ['role'],
  },
  {
    name: '0.1', day: '2026-12-23', from: '92392af0', to: 'd5c5b6d4',
    points: [
      'Your face shows when it hurts.',
      'Nobody is frozen when the host leaves.',
      'The pause menu fits a phone on its side.',
    ],
    pictures: ['pain'],
  },
  {
    name: '0.0.46', day: '2026-12-23', from: 'a283cae0', to: '92392af0',
    points: [
      'Nothing you notice: the log keeps the last word of a page that closes.',
    ],
    pictures: [],
  },
  {
    name: '0.0.45', day: '2026-12-23', from: '966da15a', to: 'a283cae0',
    points: [
      'A lamp no longer shines through whoever stands before it.',
    ],
    pictures: [],
  },
  {
    name: '0.0.44', day: '2026-12-23', from: '1ec9864f', to: '966da15a',
    points: [
      'Change your name and your character while you wait for friends.',
      'With voice on, a link to a room waits for one press on Join.',
    ],
    pictures: [],
  },
  {
    name: '0.0.43', day: '2026-12-23', from: '01e76884', to: '1ec9864f',
    points: [
      'The picture no longer bobs with every step.',
      'Lost boat parts come back.',
      'You understand your friends better, with a quiet microphone too.',
      'You hear friends from the room until the match begins.',
      'Door posts have no more spikes, and walls no longer flicker.',
    ],
    pictures: [],
  },
  {
    name: '0.0.42', day: '2026-12-23', from: '17e339d0', to: '01e76884',
    points: [
      'A guest takes in only names, looks and things the game itself knows.',
    ],
    pictures: [],
  },
  {
    name: '0.0.41', day: '2026-12-23', from: 'c4a40a12', to: '17e339d0',
    points: [
      'Nothing you notice: the log cannot be flooded.',
    ],
    pictures: [],
  },
  {
    name: '0.0.40', day: '2026-12-23', from: 'b1c002bb', to: 'c4a40a12',
    points: [
      'A new moon.',
      'People get up, hide and help each other without jumps.',
    ],
    pictures: ['moon'],
  },
  {
    name: '0.0.39', day: '2026-12-23', from: '4928e06c', to: 'b1c002bb',
    points: [
      'The killers walk like killers.',
      'What’s new is in the menu.',
    ],
    pictures: [],
  },
  {
    name: '0.0.38', day: '2026-12-23', from: 'b8745533', to: '4928e06c',
    points: [
      'Guests are no longer pulled back while they run.',
      'You feel it when a blow lands.',
    ],
    pictures: ['behind'],
  },
  {
    name: '0.0.37', day: '2026-12-23', from: '72d18db1', to: 'b8745533',
    points: [
      'You hear your friends, even in a chase: the game goes quiet while they speak.',
      'Watch the best moments again and share them.',
    ],
    pictures: ['chase', 'best'],
  },
  {
    name: '0.0.36', day: '2026-12-23', from: '6d96fefe', to: '72d18db1',
    points: [
      'Nobody trembles any more.',
    ],
    pictures: [],
  },
  {
    name: '0.0.35', day: '2026-12-23', from: 'f3e3e55d', to: '6d96fefe',
    points: [
      'On a phone it fills the screen and fits small ones too.',
      'Clues lead right up to every boat part.',
    ],
    pictures: [],
  },
  {
    name: '0.0.34', day: '2026-12-23', from: '7cd71293', to: 'f3e3e55d',
    points: [
      'Hurt? The totem heals you if you sell a friend. Or stay loyal.',
    ],
    pictures: ['offer'],
  },
  {
    name: '0.0.33', day: '2026-12-23', from: 'cb62a09a', to: '7cd71293',
    points: [
      'The camera is calmer indoors.',
    ],
    pictures: [],
  },
  {
    name: '0.0.32', day: '2026-12-23', from: '19dfa7ed', to: 'cb62a09a',
    points: [
      'A computer friend no longer stands at the helm for ever.',
    ],
    pictures: [],
  },
  {
    name: '0.0.31', day: '2026-12-23', from: 'baf574e6', to: '19dfa7ed',
    points: [
      'There are new rooms indoors.',
      'Steps are quieter, and blows count.',
    ],
    pictures: [],
  },
  {
    name: '0.0.30', day: '2026-12-23', from: '2035d39a', to: 'baf574e6',
    points: [
      'You see yourself from behind. First person is still in the settings.',
    ],
    pictures: ['view'],
  },
  {
    name: '0.0.29', day: '2026-12-23', from: '153b546d', to: '2035d39a',
    points: [
      'You walk faster.',
      'A shot from the musket stuns.',
    ],
    pictures: [],
  },
  {
    name: '0.0.28', day: '2026-12-23', from: 'c16f31dd', to: '153b546d',
    points: [
      'A killer who waits at the boat bores the totem and is sent hunting.',
      'The boat starts by itself.',
    ],
    pictures: [],
  },
  {
    name: '0.0.27', day: '2026-12-23', from: 'b2dbf64e', to: 'c16f31dd',
    points: [
      'You swim better.',
      'The sea and the mist are calmer.',
    ],
    pictures: [],
  },
  {
    name: '0.0.26', day: '2026-12-23', from: 'b78c9b10', to: 'b2dbf64e',
    points: [
      'The killers’ smoke, leaves and eyes show on the beaches too.',
    ],
    pictures: [],
  },
  {
    name: '0.0.25', day: '2026-12-23', from: 'e0cc05a6', to: 'b78c9b10',
    points: [
      'The boat’s stern is mended, and so is the sea around it.',
    ],
    pictures: [],
  },
  {
    name: '0.0.24', day: '2026-12-23', from: '1ece1279', to: 'e0cc05a6',
    points: [
      'Hide in a locker and look out through its doors.',
    ],
    pictures: ['locker'],
  },
  {
    name: '0.0.23', day: '2026-12-23', from: '615d1491', to: '1ece1279',
    points: [
      'The jungle is fuller, with a camp among the trees.',
    ],
    pictures: [],
  },
  {
    name: '0.0.22', day: '2026-12-23', from: '6d1b6588', to: '615d1491',
    points: [
      'Some nights there is a boar, and some nights a crate falls from the sky.',
      'Every killer has a trick of his own.',
    ],
    pictures: ['boar', 'crate'],
  },
  {
    name: '0.0.21', day: '2026-12-23', from: 'c48d1776', to: '6d1b6588',
    points: [
      'Every round gives the old island’s memory back.',
    ],
    pictures: [],
  },
  {
    name: '0.0.20', day: '2026-12-23', from: '869bcd9b', to: 'c48d1776',
    points: [
      'Footsteps stay when the killer hides.',
      'The camera stays above the water.',
    ],
    pictures: [],
  },
  {
    name: '0.0.19', day: '2026-12-23', from: '78e9d8df', to: '869bcd9b',
    points: [
      'Faces react.',
      'A new logo.',
    ],
    pictures: [],
  },
  {
    name: '0.0.18', day: '2026-12-23', from: '4dcbbdd3', to: '78e9d8df',
    points: [
      'All the settings, and keys you choose yourself.',
      'The camera stays out of walls.',
    ],
    pictures: ['settings'],
  },
  {
    name: '0.0.17', day: '2026-12-23', from: '8f0b6002', to: '4dcbbdd3',
    points: [
      'The room stays together when the host drops out.',
    ],
    pictures: [],
  },
  {
    name: '0.0.16', day: '2026-12-23', from: '5bc613ca', to: '8f0b6002',
    points: [
      'Punches land.',
      'The boat and the pier are solid.',
    ],
    pictures: [],
  },
  {
    name: '0.0.15', day: '2026-12-23', from: 'c5ede121', to: '5bc613ca',
    points: [
      'Menus of driftwood.',
      'A match starts in seconds.',
      'Big rooms are fairer.',
    ],
    pictures: ['driftwood'],
  },
  {
    name: '0.0.14', day: '2026-12-23', from: 'f8e08eef', to: 'c5ede121',
    points: [
      'New bodies for the tourists and for all three killers.',
    ],
    pictures: ['people'],
  },
  {
    name: '0.0.13', day: '2026-12-23', from: 'fc593c54', to: 'f8e08eef',
    points: [
      'Grass gives way, and the campfire is solid.',
    ],
    pictures: [],
  },
  {
    name: '0.0.12', day: '2026-12-23', from: '268a00c5', to: 'fc593c54',
    points: [
      'The killer feels heavier, and the menu stops for shorter moments.',
    ],
    pictures: [],
  },
  {
    name: '0.0.11', day: '2026-12-23', from: '24d3fc95', to: '268a00c5',
    points: [
      'Calmer endings.',
    ],
    pictures: [],
  },
  {
    name: '0.0.10', day: '2026-12-23', from: '5c1cd04d', to: '24d3fc95',
    points: [
      'Better falls, hills and stairs.',
      'Computer players are smarter.',
    ],
    pictures: [],
  },
  {
    name: '0.0.9', day: '2026-12-23', from: 'a503aa1e', to: '5c1cd04d',
    points: [
      'New sound: places, killers, chases and endings.',
    ],
    pictures: [],
  },
  {
    name: '0.0.8', day: '2026-12-23', from: 'ee7bad55', to: 'a503aa1e',
    points: [
      'Fewer stutters when things first appear.',
    ],
    pictures: [],
  },
  {
    name: '0.0.7', day: '2026-12-23', from: '086288ed', to: 'ee7bad55',
    points: [
      'Friends can join when the clock of their device is wrong.',
    ],
    pictures: [],
  },
  {
    name: '0.0.6', day: '2026-12-23', from: 'c31461c7', to: '086288ed',
    points: [
      'Matches are fairer.',
      'Friends wait for you at the boat.',
    ],
    pictures: [],
  },
  {
    name: '0.0.5', day: '2026-12-23', from: '4559d62d', to: 'c31461c7',
    points: [
      'A new icon.',
    ],
    pictures: [],
  },
  {
    name: '0.0.4', day: '2026-12-23', from: '78891144', to: '4559d62d',
    points: [
      'No more black screen when you come back to the page.',
      'Ghosts are faster, and the tutorial is clearer.',
    ],
    pictures: [],
  },
  {
    name: '0.0.3', day: '2026-12-23', from: 'a6f7098e', to: '78891144',
    points: [
      'A link to the game shows a picture.',
    ],
    pictures: [],
  },
  {
    name: '0.0.2', day: '2026-12-22', from: '52bc88de', to: 'a6f7098e',
    points: [
      'A new look for the whole island.',
      'Everybody gets a turn as the killer.',
      'Emotes, a tutorial and first person.',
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
