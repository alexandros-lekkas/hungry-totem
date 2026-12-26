/** The words of the awards. Which one goes to whom is decided in awards.ts, on the host, and only the short name travels. */
import type { Award } from '../sim/show';

const metres = (n: number) => (n === 1 ? '1 metre' : n < 1000 ? `${n} metres` : `${(n / 1000).toFixed(1)} km`);
const seconds = (n: number) => (n === 1 ? '1 second' : n < 100 ? `${n} seconds` : `${Math.round(n / 60)} minutes`);
const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

interface Words { title: string; fact: (n: number, other: string, what: string) => string }

/** One short title, one fact. Never a word about how good somebody is. */
export const TITLES: Record<string, Words> = {
  // Work
  porter: { title: 'Carried everything', fact: (n) => `${metres(n)} with a boat part` },
  engineer: { title: 'Did the actual work', fact: (n) => `Fitted ${n} parts` },
  butter: { title: 'Butterfingers', fact: (n, _, what) => `Dropped the ${what} ${times(n)}` },
  picnic: { title: 'Packed a picnic', fact: (n) => `Picked up ${n} snacks` },
  tourist: { title: 'Saw the sights', fact: (n) => `Visited ${n} places` },
  // Friends
  medic: { title: 'The doctor is in', fact: (n) => (n === 1 ? 'Got a friend back up' : `Got friends back up ${times(n)}`) },
  judge: { title: 'Good judge of people', fact: (_, who) => `Helped ${who} up. That was the traitor` },
  taxi: { title: 'Taxi', fact: (n, who) => `Carried ${who} ${metres(n)}` },
  luggage: { title: 'Hand luggage', fact: (n) => `Was carried ${metres(n)}` },
  shadow: { title: 'Personal space', fact: (n, who) => `${seconds(n)} right beside ${who}` },
  alone: { title: 'Table for one', fact: (n) => `${seconds(n)} without a friend near` },
  friendly: { title: 'Friendly fire', fact: (_, who) => `Knocked ${who} over` },
  // Him
  duck: { title: 'Missed me', fact: () => 'Dodged the killer at the last second' },
  panic: { title: 'So much for stealth', fact: (_, __, what) => what === 'scream' ? 'It screamed. The killer heard.' : 'The whole group ran for it' },
  whisker: { title: 'By a whisker', fact: (n) => `The killer was ${n} cm away` },
  slippery: { title: 'Slippery', fact: (n) => `Got away from the killer ${times(n)}` },
  neighbour: { title: 'Worst seat in the house', fact: (n) => `${seconds(n)} close to the killer` },
  boxer: { title: 'Started it', fact: (n) => `Floored the killer ${times(n)}` },
  lives: { title: 'Nine lives', fact: (n) => `Went down ${times(n)}. Got up ${times(n)}` },
  scratch: { title: 'Not a scratch', fact: (n) => `The killer came close ${times(n)}` },
  courier: { title: 'Special delivery', fact: (n, _, what) => `Hit the killer with a ${what}${n > 1 ? ` ${times(n)}` : ''}` },
  haunt: { title: 'Still working', fact: (n) => `Dead. Still annoyed the killer ${times(n)}` },
  above: { title: 'Upstairs neighbour', fact: (n) => `${seconds(n)} right above the killer` },
  limping: { title: 'Walk it off', fact: () => 'Finished on one heart' },
  // The body
  cardio: { title: 'Cardio', fact: (n) => `Ran ${metres(n)}` },
  bush: { title: 'Professional bush', fact: (n) => `Hid for ${seconds(n)}` },
  swim: { title: 'Went for a swim', fact: (n) => `${seconds(n)} in the sea` },
  gravity: { title: 'Gravity wins', fact: (n) => `Fell over ${times(n)}` },
  plunge: { title: 'The quick way down', fact: (n) => `${metres(n)}, all at once` },
  gnome: { title: 'Garden gnome', fact: (n) => `Did not move for ${seconds(n)}` },
  dancer: { title: 'Not now', fact: (n, _, what) => (what === 'dance' ? 'Danced in front of the killer' : what === 'say' ? 'Stopped to talk to the killer' : `Stopped to talk ${times(n)}`) },
  snare: { title: 'Found the trap', fact: (n) => (n === 1 ? 'With one foot' : `${n} traps, in fact`) },
  boar: { title: 'Met the boar', fact: () => 'The boar won' },
  hooked: { title: 'Catch of the day', fact: (n) => `Hooked ${times(n)}` },
  // The end
  back: { title: 'Back from the dead', fact: (n) => `Gone for ${seconds(n)}` },
  late: { title: 'Fashionably late', fact: (n) => (n < 2 ? 'Aboard with a second to spare' : `Aboard with ${n} seconds to spare`) },
  packed: { title: 'Already packed', fact: (n) => `At the boat ${seconds(n)} early` },
  close: { title: 'So close', fact: (n) => `${metres(n)} from the boat` },
  solo: { title: 'Team player', fact: () => 'The only one who got away' },
  ghost: { title: 'Early night', fact: (n) => `A ghost since ${clock(n)}` },
  // The traitor
  thief: { title: 'Nothing personal', fact: (n, _, what) => (n === 1 ? `Took the ${what} back out` : `Robbed the boat ${times(n)}`) },
  redhand: { title: 'Red-handed', fact: (n) => `Found out at ${clock(n)}` },
  // The killer
  fullhouse: { title: 'Full house', fact: () => 'Nobody left' },
  airy: { title: 'Mostly air', fact: (n) => `Missed ${times(n)}` },
  dizzy: { title: 'Seeing stars', fact: (n) => `Floored ${times(n)}` },
  trainer: { title: 'Personal trainer', fact: (n, who) => `Chased ${who} for ${seconds(n)}` },
  oneofus: { title: 'One of us', fact: (n) => `Wore a borrowed face ${times(n)}` },
  busy: { title: 'Busy night', fact: (n) => `Put somebody on the ground ${times(n)}` },
  angler: { title: 'Gone fishing', fact: (n) => (n === 1 ? 'Hooked one' : `Hooked somebody ${times(n)}`) },
  waved: { title: 'Waved them off', fact: (n) => (n === 1 ? 'One got away' : `${n} got away`) },
  hike: { title: 'Long walk', fact: (n) => `Walked ${metres(n)}` },
};

export const factOf = (a: Award, name: (id: number) => string): string => TITLES[a.title]?.fact(a.n, a.to >= 0 ? name(a.to) : '', a.what ?? '') ?? '';
