/** What changed, newest first, in a player's words. One entry a day at most five lines; whoever releases adds the line. */
export interface News { day: string; lines: string[] }
export const NEWS: News[] = [
  { day: '2026-12-23', lines: [
    'You can hear your friends in a chase: the whole game gets quieter while somebody talks.',
    'The totem now makes a wounded player an offer. Selling a friend is your choice.',
    'You see yourself from behind. V changes the view.',
    'The best moments play after every match, and you can share them.',
    'The killers walk properly, and the game runs better on weak phones.',
  ] },
  { day: '2026-12-22', lines: [
    'A new island every round.',
    'Play on a phone, and offline after the first visit.',
    'A friend plays the killer, and everybody gets a turn.',
  ] },
];
