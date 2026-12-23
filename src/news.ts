/** What changed, newest first, in a player's words. One entry a day at most five lines; whoever releases adds the line. */
export interface News { day: string; lines: string[] }
export const NEWS: News[] = [
  { day: '2026-12-24', lines: [
    'A smooth new home screen, on computers and phones.',
    'A killer who waits at the boat gets swallowed by the ground.',
    'You see where a boat part fell, and when a coconut would help.',
    'The survivors look better, and the bridges are new.',
    'Your card says who you are, what to do and which keys to use.',
  ] },
  { day: '2026-12-23', lines: [
    'You can hear your friends in a chase: the whole game gets quieter while somebody talks.',
    'The totem now makes a wounded player an offer. Selling a friend is your choice.',
    'You see yourself from behind now, not only through your own eyes.',
    'The best moments play after every match, and you can share them.',
    'The killers walk properly, and the game runs better on weak phones.',
  ] },
  { day: '2026-12-22', lines: [
    'A new island every round.',
    'Play on a phone, and offline after the first visit.',
    'A friend plays the killer, and everybody gets a turn.',
  ] },
];
