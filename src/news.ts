/**
 * What changed, newest first, in a player's words: a picture and one short sentence each.
 * To add one: put a picture from the real game, without signs or keys, in public/news as webp, 960x540, about 30 KB
 * (convert shot.jpg -resize 960x540^ -gravity center -extent 960x540 -quality 62 public/news/boar.webp), then write its name and
 * the sentence below. At most six a day: the biggest first, the smallest left out. test/news.test.ts checks all of this.
 */
export interface News { day: string; lines: [picture: string, words: string][] }
export const NEWS: News[] = [
  { day: '2026-12-24', lines: [
    ['mist', 'As the killer, stand still: the mist shows steps.'],
    ['boar', 'Every night is different. This one has a boar.'],
    ['crate', 'Some nights a crate falls from the sky.'],
    ['lock', 'Some nights a boat part is locked in a house.'],
    ['ghost', 'The dead can throw things at the killer.'],
    ['show', 'Every match ends with a show: betrayals and awards.'],
  ] },
  { day: '2026-12-23', lines: [
    ['offer', 'Hurt? The totem heals you, if you sell a friend.'],
    ['behind', 'You now see yourself from behind.'],
    ['chase', 'You hear your friends, even in a chase.'],
    ['best', 'Watch the best moments again and share them.'],
  ] },
  { day: '2026-12-22', lines: [
    ['islands', 'A new island every round.'],
    ['phone', 'Play on your phone, even offline.'],
    ['killer', 'Everybody gets a turn as the killer.'],
  ] },
];
